import { doc, getDoc, getDocFromCache, getDocs, query, runTransaction, where, type DocumentReference, type Transaction } from "firebase/firestore";
import { db } from "../firebase";
import { fromDay, today } from "../dates";
import { fromSnap } from "../live";
import { nextId, planNext, startOver } from "../recurrence";
import { format } from "date-fns";
import type { Day, Space, Status, Task } from "../types";
import { amAdmin, col, me, newRef, now, ref } from "./core";
import { activityCol } from "./tasks";

export const subtasksOf = async (wid: string, id: string) => (await getDocs(query(col(wid, "tasks"), where("parentId", "==", id)))).docs;
/** The open page listens to these already, so this normally costs nothing. */
export const spaceStatuses = async (wid: string, spaceId: string): Promise<Status[]> => {
  const r = ref(wid, "spaces", spaceId);
  return fromSnap<Space>(await getDocFromCache(r).catch(() => getDoc(r))).statuses ?? [];
};
const body = (t: object) => Object.fromEntries(Object.entries(t).filter(([k]) => !["id", "createdAt", "updatedAt"].includes(k)));

/**
 * Reads what the next task needs, inside a transaction that finishes `t`. Returns a function that writes it, or null when
 * nothing repeats. The repeat moves to the next task and the ids follow from this one, so it can't be made twice.
 */
export async function prepareNext(tx: Transaction, wid: string, t: Task, statuses: Status[], subs: Task[]) {
  const plan = t.completedAt ? null : planNext(t, statuses, today());
  if (!plan) return null;
  let id = nextId(t.id);
  let made: Task | null = null;
  // An earlier round that was finished or stopped repeating is history: use the id after it.
  for (;;) {
    const s = await tx.get(ref(wid, "tasks", id));
    made = s.exists() ? fromSnap<Task>(s) : null;
    if (!made || (made.recurrence && !made.completedAt)) break;
    id = nextId(id);
  }
  return (): Day | null => {
    if (made) return null;
    const uid = me().uid;
    const stamp = { createdBy: uid, createdAt: now(), updatedAt: now() };
    const order = Date.now();
    // It stays with whoever made the first one, so that person can still delete it.
    tx.set(ref(wid, "tasks", id), { ...body(t), ...body(plan.data), order, ...stamp, createdBy: t.createdBy, repeatOf: t.id });
    tx.set(doc(activityCol(wid, id), "repeat"), { actorId: uid, text: "finished the previous one, so this repeat was added", createdAt: now() });
    subs.forEach((s, i) => tx.set(newRef(wid, "tasks"), { ...body(startOver(s, plan.statusId, plan.shift)), parentId: id, order: order + i, ...stamp }));
    return plan.day;
  };
}

/**
 * A transaction that may add a next task. When someone else added it a moment ago, the rules refuse ours outright
 * instead of asking for another try, so look again: by then there is nothing left to add.
 */
export async function transact<T>(work: (tx: Transaction) => Promise<T>, tries = 3): Promise<T> {
  try { return await runTransaction(db, work); } catch (e) {
    if ((e as { code?: string }).code !== "permission-denied" || tries <= 1) throw e;
    await new Promise((r) => setTimeout(r, 150));
    return transact(work, tries - 1);
  }
}

/** Changes the status of a task that repeats, or did. Resolves to the due day of the next one if that was added. */
export async function saveRepeatingStatus(wid: string, task: Task, status: Status, extra: Partial<Task>, note?: string): Promise<Day | null> {
  const target = ref(wid, "tasks", task.id);
  const finishing = status.kind === "done";
  const [subs, statuses, next] = await Promise.all([
    finishing ? subtasksOf(wid, task.id) : [], finishing ? spaceStatuses(wid, task.spaceId) : [],
    finishing ? null : getDoc(ref(wid, "tasks", nextId(task.id))).catch(() => null),
  ]);
  // Rounds added before `repeatOf` existed can only be taken back by the people who may delete them.
  const mayUndo = !!next?.exists() && (next.data().repeatOf === task.id || next.data().createdBy === me().uid || await amAdmin(wid));
  const nextSubs = mayUndo ? await subtasksOf(wid, next.id) : [];
  return transact(async (tx) => {
    const fresh = fromSnap<Task>(await tx.get(target));
    const add = finishing ? await prepareNext(tx, wid, fresh, statuses, subs.map((d) => fromSnap<Task>(d))) : null;
    const undo = mayUndo && fresh.completedAt && !fresh.recurrence ? await untouched(tx, [next.ref, ...nextSubs.map((d) => d.ref)]) : null;
    const patch: Partial<Task> = { ...extra, statusId: status.id, completedAt: finishing ? (fresh.completedAt ?? Date.now()) : null };
    if (add) patch.recurrence = null;
    if (undo?.[0].recurrence) {
      // Reopened before anyone touched the next one: put the repeat back and take that one away.
      patch.recurrence = undo[0].recurrence;
      undo.forEach((t) => tx.delete(ref(wid, "tasks", t.id)));
      tx.delete(doc(activityCol(wid, next!.id), "repeat"));
    }
    tx.update(target, { ...patch, updatedAt: now() });
    if (note) tx.set(doc(activityCol(wid, task.id)), { actorId: me().uid, text: note, createdAt: now() });
    return add?.() ?? null;
  });
}
/** The tasks, if they are all exactly as they were added. */
async function untouched(tx: Transaction, refs: DocumentReference[]): Promise<Task[] | null> {
  const all = await Promise.all(refs.map((r) => tx.get(r)));
  return all.every((s) => s.exists() && !s.data().completedAt && s.data().createdAt?.isEqual?.(s.data().updatedAt)) ? all.map((s) => fromSnap<Task>(s)) : null;
}
export const nextNotice = (title: string, day: Day) => `“${title.length > 50 ? `${title.slice(0, 47)}…` : title}” repeats. The next one is due ${format(fromDay(day), "EEE d MMM yyyy")}.`;
