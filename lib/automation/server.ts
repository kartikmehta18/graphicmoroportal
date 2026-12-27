import { FieldValue, type DocumentReference, type Firestore, type QuerySnapshot } from "firebase-admin/firestore";
import { planNext, nextId, startOver } from "../recurrence";
import { localTime } from "../server/digest";
import { appUrl } from "../server/email";
import { pushFromJob, type JobPushes } from "../server/push";
import type { Automation, Channel, CustomField, Member, Space, Task, TaskList, Workspace } from "../types";
import { claimId, dueDays, inScope, matching, plan, usable, type World } from "./engine";

const rows = <T>(s: QuerySnapshot) => s.docs.map((d) => ({ ...d.data(), id: d.id }) as T);
const stamp = () => FieldValue.serverTimestamp();
const ms = (v: unknown) => (typeof v === "number" ? v : ((v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0));

/**
 * Due-date automations, from the hour the workspace gets its daily digest. Each one runs once per task and due date:
 * a claim is written together with everything it changes. Returns how many ran and how many failed.
 */
export async function runDueAutomations(db: Firestore, now: number, only?: string) {
  const count = { automations: 0, errors: 0 };
  const workspaces = only ? [await db.doc(`workspaces/${only}`).get()] : (await db.collection("workspaces").get()).docs;
  for (const snap of workspaces) {
    const ws = snap.data() as Workspace | undefined;
    if (!ws) continue;
    const { day, hour } = localTime(now, ws.timezone);
    if (hour < (ws.digestHour ?? 9)) continue;
    try {
      const found = rows<Automation>(await snap.ref.collection("automations").where("trigger.type", "==", "due").get())
        // Automations of people who left do nothing: nobody is there to answer for them.
        .filter((a) => a.enabled && usable(a) && ws.memberIds.includes(a.createdBy));
      if (!found.length) continue;
      const get = async <T>(name: string) => rows<T>(await snap.ref.collection(name).get());
      const [spaces, lists, people, fields] = await Promise.all([get<Space>("spaces"), get<TaskList>("lists"), get<Member>("members"), get<CustomField>("fields")]);
      for (const a of found) {
        if (a.trigger.type !== "due") continue;
        const due = dueDays(a.trigger.offsetDays, day);
        const tasks = rows<Task>(await snap.ref.collection("tasks").where("dueDate", "in", due).get()).filter((t) => inScope(a, t) && !t.completedAt);
        for (const t of tasks) {
          try {
            const sent = await runOne(db, snap.ref, a.id, t.id, { spaces, lists, people: people.filter((p) => ws.memberIds.includes(p.id)), today: day, taskUrl: "" }, due, fields, now);
            if (!sent) continue;
            count.automations++;
            await pushFromJob(db, snap.id, sent, now);
          } catch (e) {
            count.errors++;
            console.error(`[jobs] automation ${a.id} on task ${t.id} failed: ${e instanceof Error ? e.message : e}`);
          }
        }
      }
    } catch (e) {
      count.errors++;
      console.error(`[jobs] automations for ${snap.id} failed: ${e instanceof Error ? e.message : e}`);
    }
  }
  return count;
}

function runOne(db: Firestore, wsRef: DocumentReference, automationId: string, taskId: string, base: World, due: string[], fields: CustomField[], now: number): Promise<JobPushes | false> {
  const taskRef = wsRef.collection("tasks").doc(taskId);
  return db.runTransaction(async (tx) => {
    // Everything is read again here, because it may have changed since the search.
    const [wsSnap, aSnap, tSnap] = await tx.getAll(wsRef, wsRef.collection("automations").doc(automationId), taskRef);
    const ws = wsSnap.data() as Workspace | undefined;
    const a = { ...aSnap.data(), id: aSnap.id, createdAt: ms(aSnap.data()?.createdAt) } as Automation;
    const t = { ...tSnap.data(), id: tSnap.id } as Task;
    const statuses = base.spaces.find((s) => s.id === t.spaceId)?.statuses ?? [];
    const open = tSnap.exists && !t.completedAt && statuses.find((s) => s.id === t.statusId)?.kind !== "done";
    if (!ws || !aSnap.exists || !usable(a) || !ws.memberIds.includes(a.createdBy) || !open || !t.dueDate || !due.includes(t.dueDate)) return false;
    const world = { ...base, taskUrl: `${appUrl()}/w/${wsRef.id}/l/${t.listId}?task=${t.id}` };
    if (!matching([a], [{ type: "due" }], t, world).length) return false;
    const claim = wsRef.collection("jobRuns").doc(claimId(a.id, t.id, t.dueDate));
    if ((await tx.get(claim)).exists) return false;

    const p = plan([a], t, world);
    const problems = p.problems.map((x) => x.text);
    const channelIds = [...new Set(p.sends.flatMap((s) => (s.kind === "post" ? [s.channelId] : [])))];
    const channels = new Map<string, Channel>();
    for (const id of channelIds) {
      const c = id && !id.includes("/") ? ((await tx.get(wsRef.collection("channels").doc(id))).data() as Channel | undefined) : undefined;
      if (c?.type === "channel" && (!c.private || c.memberIds.includes(a.createdBy))) channels.set(id, c);
      else problems.push("it can’t post in its channel, because the channel is gone or you are not in it");
    }
    const finished = p.status?.kind === "done";
    const subs = finished || p.changes.listId ? (await tx.get(wsRef.collection("tasks").where("parentId", "==", t.id))).docs : [];
    const next = finished ? planNext(t, statuses, base.today) : null;
    // Same steps as prepareNext in lib/data/repeat.ts.
    let nextRef = wsRef.collection("tasks").doc(nextId(t.id));
    let made: Task | undefined;
    if (next) {
      while ((made = (await tx.get(nextRef)).data() as Task | undefined) && (!made.recurrence || made.completedAt)) nextRef = wsRef.collection("tasks").doc(nextId(nextRef.id));
    }

    tx.create(claim, { at: now });
    const actor = a.createdBy;
    const history = (ref: DocumentReference, text: string) => tx.set(ref.collection("activity").doc(), { actorId: actor, text, createdAt: stamp() });
    const sent = { notes: [] as string[], messages: [] as { authorId: string; channelId: string; messageId: string }[] };
    const inbox = (recipientId: string, kind: string, title: string, body: string, href = `l/${p.changes.listId ?? t.listId}?task=${t.id}`, r = wsRef.collection("notifications").doc()) =>
      sent.notes.push(r.id) && tx.set(r, { recipientId, actorId: actor, kind, title: title.slice(0, 200), body: body.slice(0, 500), href, read: false, createdAt: stamp() });

    const comments = p.sends.filter((s) => s.kind === "comment");
    if (Object.keys(p.changes).length || comments.length) {
      const away = p.changes.spaceId;
      const lost = (custom: Task["custom"]) => Object.fromEntries(fields.filter((f) => away && f.spaceId && f.spaceId !== away && custom && f.id in custom).map((f) => [`custom.${f.id}`, FieldValue.delete()]));
      tx.update(taskRef, {
        ...p.changes, ...lost(t.custom), ...(p.status ? { completedAt: finished ? now : null } : {}), ...(next ? { recurrence: null } : {}),
        ...(comments.length ? { commentCount: FieldValue.increment(comments.length) } : {}), updatedAt: stamp(),
      });
      if (p.changes.listId) subs.forEach((s) => tx.update(s.ref, { listId: p.changes.listId, ...(away ? { spaceId: away, statusId: p.changes.statusId, completedAt: null } : {}), ...lost(s.data().custom), updatedAt: stamp() }));
    }
    p.history.forEach((text) => history(taskRef, text));
    if (next && !made) {
      const by = { createdBy: actor, createdAt: stamp(), updatedAt: stamp() };
      const data = (x: object) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== "id"));
      tx.set(nextRef, { ...data(next.data), order: now, ...by, createdBy: t.createdBy, repeatOf: t.id });
      history(nextRef, "finished the previous one, so this repeat was added");
      subs.forEach((s, i) => tx.set(wsRef.collection("tasks").doc(), { ...data(startOver(s.data() as Task, next.statusId, next.shift)), parentId: nextRef.id, order: now + i, ...by }));
    }
    p.assigned.forEach((x) => inbox(x.userId, "assigned", `Assigned to you: ${t.title}`, `By the automation “${a.name}”.`));
    for (const s of p.sends) {
      const written = { authorId: actor, mentions: [], createdAt: stamp(), editedAt: null };
      if (s.kind === "comment") tx.set(taskRef.collection("comments").doc(), { ...written, text: s.text });
      else if (s.kind === "notify") s.to.forEach((id) => inbox(id, "due", s.title, s.body));
      else if (channels.has(s.channelId)) {
        const c = wsRef.collection("channels").doc(s.channelId);
        const m = c.collection("messages").doc();
        sent.messages.push({ authorId: actor, channelId: s.channelId, messageId: m.id });
        tx.set(m, { ...written, text: s.text, reactions: {}, replyCount: 0, lastReplyAt: null, postId: null });
        tx.update(c, { lastMessageAt: stamp(), lastMessageBy: actor });
      }
    }
    if (problems.length) inbox(actor, "due", `The automation “${a.name}” did not finish`, `On “${t.title}”: ${[...new Set(problems)].join("; ")}.`, "automations");
    return sent;
  });
}
