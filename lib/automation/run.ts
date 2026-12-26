import { doc, getDoc, getDocFromCache, getDocs, getDocsFromCache, increment, query, where, writeBatch } from "firebase/firestore";
import { toast } from "@/components/ui/toast";
import { col, me, now, ref, type WorkspaceCollection } from "../data/core";
import { foreignFields, withoutFields } from "../data/fields";
import { notify } from "../data/notifications";
import { nextNotice, prepareNext, subtasksOf, transact } from "../data/repeat";
import { activityCol, commentsCol, taskHref } from "../data/tasks";
import { messagesCol, pushChat } from "../data/chat";
import { today } from "../dates";
import { db } from "../firebase";
import { fromSnap } from "../live";
import type { Automation, Channel, Member, Space, Task, TaskList } from "../types";
import { matching, plan, usable, type Plan, type Send, type TaskEvent, type World } from "./engine";

let queue: Promise<void> = Promise.resolve();
/**
 * Runs the automations a change sets off, in this person's browser and name. Called after the change is saved, never
 * waited for, one at a time. What automations change does not come back here, so they can't set each other off.
 */
export function taskChanged(wid: string, task: Pick<Task, "id" | "spaceId" | "parentId">, events: TaskEvent[]) {
  if (task.parentId || !events.length) return;
  queue = queue.then(() => run(wid, task, events)).catch((e) => {
    console.warn("Automations did not run", e);
    complain("Your change is saved, but an automation could not run. Check your connection.");
  });
}
const said = new Map<string, number>();
/** Changing twenty tasks at once must not show the same message twenty times. */
function complain(text: string) {
  if (Date.now() - (said.get(text) ?? 0) < 60_000) return;
  said.set(text, Date.now());
  toast(text, { tone: "error" });
}

/** The open page listens to these collections, so they are normally in memory. */
async function known<T>(wid: string, name: WorkspaceCollection): Promise<T[]> {
  const cached = await getDocsFromCache(col(wid, name));
  return (cached.empty ? await getDocs(col(wid, name)) : cached).docs.map((d) => fromSnap<T>(d));
}

async function run(wid: string, task: Pick<Task, "id" | "spaceId">, events: TaskEvent[]) {
  const found = await getDocs(query(col(wid, "automations"), where("spaceId", "==", task.spaceId))).catch((e) => {
    if (e.code === "permission-denied") return null; // left the workspace, or it was deleted
    throw e;
  });
  const all = (found?.docs ?? []).map((d) => fromSnap<Automation>(d)).filter((a) => a.enabled && usable(a) && events.some((e) => e.type === a.trigger.type));
  if (!all.length) return;
  const [spaces, lists, people] = await Promise.all([known<Space>(wid, "spaces"), known<TaskList>(wid, "lists"), known<Member>(wid, "members")]);
  const wants = (type: string) => all.some((a) => a.actions.some((x) => x.type === type));
  const subs = wants("moveToList") || wants("setStatus") ? await subtasksOf(wid, task.id) : [];
  const away = lists.filter((l) => l.spaceId !== task.spaceId && all.some((a) => a.actions.some((x) => x.type === "moveToList" && x.listId === l.id)));
  const foreign = Object.fromEntries(await Promise.all([...new Set(away.map((l) => l.spaceId))].map(async (s) => [s, await foreignFields(wid, s)] as const)));

  const target = ref(wid, "tasks", task.id);
  const done = await transact(async (tx) => {
    const snap = await tx.get(target);
    if (!snap.exists()) return null;
    const t = fromSnap<Task>(snap);
    const world: World = { spaces, lists, people, today: today(), taskUrl: `${location.origin}/w/${wid}/${taskHref(t)}` };
    const p = plan(matching(all, events, t, world), t, world);
    if (!Object.keys(p.changes).length) return { p, t, next: null };
    const finished = p.status?.kind === "done";
    const add = finished ? await prepareNext(tx, wid, t, spaces.find((s) => s.id === t.spaceId)?.statuses ?? [], subs.map((d) => fromSnap<Task>(d))) : null;
    const completion = p.status ? { completedAt: finished ? (t.completedAt ?? Date.now()) : null } : {};
    const lost = p.changes.spaceId ? (foreign[p.changes.spaceId] ?? []) : [];
    tx.update(target, { ...p.changes, ...completion, ...(add ? { recurrence: null } : {}), ...withoutFields(t.custom, lost), updatedAt: now() });
    p.history.forEach((text) => tx.set(doc(activityCol(wid, t.id)), { actorId: me().uid, text, createdAt: now() }));
    if (p.changes.listId) {
      const { listId, spaceId, statusId } = p.changes;
      const patch = { listId, updatedAt: now(), ...(spaceId && spaceId !== t.spaceId ? { spaceId, statusId, completedAt: null } : {}) };
      subs.forEach((s) => tx.update(s.ref, { ...patch, ...withoutFields(s.data().custom, lost) }));
    }
    const day = add?.();
    return { p, t: { ...t, ...p.changes }, next: day ? nextNotice(t.title, day) : null };
  });
  if (!done) return;
  if (done.next) toast(done.next);
  await sendAll(wid, done.t, done.p);
}

async function sendAll(wid: string, t: Task, p: Plan) {
  const who = me().uid;
  const problems = p.problems.map((x) => `${x.by.name}: ${x.text}`);
  for (const x of p.assigned) {
    void notify(wid, { recipientIds: [x.userId], kind: "assigned", title: `Assigned to you: ${t.title}`, body: `By the automation “${x.by.name}”.`, href: taskHref(t) });
  }
  for (const s of p.sends) {
    try { await send(wid, who, t, s); } catch (e) {
      console.warn("Automation step failed", e);
      problems.push(`${s.by.name}: ${s.kind === "post" ? "its message was not posted. The channel is gone, or you can’t post in it" : "its comment was not added"}`);
    }
  }
  [...new Set(problems)].forEach((text) => complain(`Your change is saved, but an automation did not finish. ${text}.`));
}
async function send(wid: string, authorId: string, t: Task, s: Send) {
  if (s.kind === "notify") return void notify(wid, { recipientIds: s.to, kind: "comment", title: s.title, body: s.body, href: taskHref(t) });
  const b = writeBatch(db);
  const base = { authorId, text: s.text, mentions: [], createdAt: now(), editedAt: null };
  let alert = () => {};
  if (s.kind === "comment") {
    b.set(doc(commentsCol(wid, t.id)), base);
    b.update(ref(wid, "tasks", t.id), { commentCount: increment(1), updatedAt: now() });
  } else {
    const r = ref(wid, "channels", s.channelId);
    const c = fromSnap<Partial<Channel>>(await getDocFromCache(r).catch(() => getDoc(r)));
    if (c.type !== "channel") throw new Error("Not a channel");
    const m = doc(messagesCol(wid, s.channelId));
    alert = () => pushChat(wid, { id: s.channelId, memberIds: c.memberIds ?? [] }, m.id);
    b.set(m, { ...base, reactions: {}, replyCount: 0, lastReplyAt: null, postId: null });
    b.update(r, { lastMessageAt: now(), lastMessageBy: authorId });
  }
  await b.commit();
  alert();
}
