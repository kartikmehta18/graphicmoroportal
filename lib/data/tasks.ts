import { addDoc, arrayRemove, arrayUnion, collection, doc, getDoc, getDocFromCache, getDocs, increment, query, updateDoc, where, writeBatch } from "firebase/firestore";
import { taskChanged } from "../automation/run";
import type { TaskEvent } from "../automation/engine";
import { db } from "../firebase";
import { fromSnap } from "../live";
import type { Status, Task } from "../types";
import { col, deleteAll, me, newRef, now, ref } from "./core";
import { foreignFields, withoutFields } from "./fields";
import { notify } from "./notifications";
import { nextNotice, saveRepeatingStatus } from "./repeat";
import { toast } from "@/components/ui/toast";

export const taskHref = (t: Pick<Task, "id" | "listId">) => `l/${t.listId}?task=${t.id}`;
export const commentsCol = (wid: string, tid: string) => collection(ref(wid, "tasks", tid), "comments");
export const activityCol = (wid: string, tid: string) => collection(ref(wid, "tasks", tid), "activity");

export type NewTask = Pick<Task, "listId" | "spaceId" | "title" | "statusId"> &
  Partial<Pick<Task, "parentId" | "description" | "priority" | "assigneeIds" | "tags" | "startDate" | "dueDate" | "estimateMinutes" | "completedAt" | "custom">>;

export async function createTask(wid: string, input: NewTask): Promise<string> {
  const uid = me().uid;
  const r = newRef(wid, "tasks");
  // An explicit undefined would otherwise replace the default below and leave the field out.
  const given = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
  const b = writeBatch(db);
  b.set(r, {
    parentId: null, description: "", priority: null, assigneeIds: [], tags: [], startDate: null, dueDate: null,
    estimateMinutes: null, checklist: [], links: [], blockedBy: [], completedAt: null, commentCount: 0,
    ...given, title: input.title.trim(), order: Date.now(), createdBy: uid, createdAt: now(), updatedAt: now(),
  });
  b.set(doc(activityCol(wid, r.id)), { actorId: uid, text: "created this task", createdAt: now() });
  await b.commit();
  if (input.assigneeIds?.length) {
    void notify(wid, { recipientIds: input.assigneeIds, kind: "assigned", title: `Assigned to you: ${input.title.trim()}`, href: taskHref({ id: r.id, listId: input.listId }) });
  }
  taskChanged(wid, { id: r.id, spaceId: input.spaceId, parentId: input.parentId ?? null }, [{ type: "created" }, ...(input.assigneeIds?.length ? [{ type: "assigned" } as const] : [])]);
  return r.id;
}

/** Saves a change. `activity` ("changed priority to High") adds a line to the task's history. */
export async function updateTask(wid: string, id: string, patch: Partial<Omit<Task, "id" | "createdBy" | "createdAt" | "updatedAt">>, activity?: string) {
  const target = ref(wid, "tasks", id);
  // Automations need to know what it was before.
  const watched = patch.priority !== undefined || patch.assigneeIds !== undefined;
  const before = watched ? await getDocFromCache(target).catch(() => getDoc(target)).then((s) => fromSnap<Task>(s), () => null) : null;
  const b = writeBatch(db);
  b.update(target, { ...patch, updatedAt: now() });
  if (activity) b.set(doc(activityCol(wid, id)), { actorId: me().uid, text: activity, createdAt: now() });
  await b.commit();
  if (!before?.spaceId) return;
  const events: TaskEvent[] = [];
  if (patch.priority !== undefined && patch.priority !== before.priority) events.push({ type: "priority", to: patch.priority });
  if (patch.assigneeIds?.some((x) => !before.assigneeIds.includes(x))) events.push({ type: "assigned" });
  taskChanged(wid, before, events);
}
/** Always change status through this, so completedAt stays right, repeating tasks come back and automations run. */
export async function setStatus(wid: string, task: Task, status: Status, extra: Partial<Task> = {}) {
  const note = status.id === task.statusId ? undefined : `moved this to ${status.name}`;
  const done = status.kind === "done";
  // Reopening may have to take back the next one. An undo passes the task as it was, so completedAt can be missing.
  if (!task.parentId && (task.recurrence || (!done && task.completedAt))) {
    const next = await saveRepeatingStatus(wid, task, status, extra, note);
    if (next) toast(nextNotice(task.title, next));
  } else await updateTask(wid, task.id, { ...extra, statusId: status.id, completedAt: done ? (task.completedAt ?? Date.now()) : null }, note);
  if (note) taskChanged(wid, task, [{ type: "status", from: task.statusId, to: status.id }]);
}

export async function toggleAssignee(wid: string, task: Task, userId: string, userName: string) {
  const on = !task.assigneeIds.includes(userId);
  const b = writeBatch(db);
  b.update(ref(wid, "tasks", task.id), { assigneeIds: on ? arrayUnion(userId) : arrayRemove(userId), updatedAt: now() });
  b.set(doc(activityCol(wid, task.id)), { actorId: me().uid, text: `${on ? "assigned" : "unassigned"} ${userName}`, createdAt: now() });
  await b.commit();
  if (on) void notify(wid, { recipientIds: [userId], kind: "assigned", title: `Assigned to you: ${task.title}`, href: taskHref(task) });
  if (on) taskChanged(wid, task, [{ type: "assigned" }]);
}

/** Moves a task and its subtasks. In another space they lose the values of fields that space does not have. Pass the target space's first status when the space changes. */
export async function moveTask(wid: string, task: Task, target: { listId: string; spaceId: string; statusId?: string }) {
  const [subs, foreign] = await Promise.all([getDocs(query(col(wid, "tasks"), where("parentId", "==", task.id))), target.spaceId === task.spaceId ? [] : foreignFields(wid, target.spaceId)]);
  const b = writeBatch(db);
  const patch = { ...target, updatedAt: now(), ...(target.statusId ? { completedAt: null } : {}) };
  b.update(ref(wid, "tasks", task.id), { ...patch, ...withoutFields(task.custom, foreign) });
  subs.docs.forEach((d) => b.update(d.ref, { ...patch, ...withoutFields(d.data().custom, foreign) }));
  await b.commit();
}

/** The most tasks whose comments and history go in one write: the rules look each task up, and may only look up 20 documents. */
const TASKS_AT_ONCE = 15;
/** Deletes the task, its subtasks, and their comments and history. Only whoever made the task, or an admin, may. */
export async function deleteTask(wid: string, id: string) {
  const subs = (await getDocs(query(col(wid, "tasks"), where("parentId", "==", id)))).docs.map((d) => d.id);
  const all = [...subs, id]; // the task itself last: the right to delete its subtasks comes from it
  const extras = await Promise.all(all.map(async (t) =>
    (await Promise.all([getDocs(commentsCol(wid, t)), getDocs(activityCol(wid, t))])).flatMap((s) => s.docs.map((d) => d.ref))));
  // The rules only let go of comments and history once their task is gone.
  await deleteAll(all.map((t) => ref(wid, "tasks", t)));
  try {
    for (let i = 0; i < extras.length; i += TASKS_AT_ONCE) await deleteAll(extras.slice(i, i + TASKS_AT_ONCE).flat());
  } catch (e) { console.warn("The task is deleted, but some of its comments or history are still stored", e); }
}

export async function addComment(wid: string, task: Task, text: string, mentions: string[]) {
  const b = writeBatch(db);
  b.set(doc(commentsCol(wid, task.id)), { authorId: me().uid, text: text.trim(), mentions, createdAt: now(), editedAt: null });
  b.update(ref(wid, "tasks", task.id), { commentCount: increment(1), updatedAt: now() });
  await b.commit();
  const who = me().displayName ?? "A teammate";
  void notify(wid, { recipientIds: mentions, kind: "mention", title: `${who} mentioned you in ${task.title}`, body: text, href: taskHref(task) });
  void notify(wid, {
    recipientIds: [...task.assigneeIds, task.createdBy].filter((id) => !mentions.includes(id)),
    kind: "comment", title: `${who} commented on ${task.title}`, body: text, href: taskHref(task),
  });
}
export const editComment = (wid: string, tid: string, id: string, text: string) => updateDoc(doc(commentsCol(wid, tid), id), { text: text.trim(), editedAt: Date.now() });
export async function deleteComment(wid: string, tid: string, id: string) {
  // Together, so a comment that two people delete at once is counted once.
  const b = writeBatch(db);
  b.delete(doc(commentsCol(wid, tid), id));
  b.update(ref(wid, "tasks", tid), { commentCount: increment(-1) });
  await b.commit();
}
export const logActivity = (wid: string, tid: string, text: string) => addDoc(activityCol(wid, tid), { actorId: me().uid, text, createdAt: now() });
