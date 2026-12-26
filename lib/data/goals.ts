import { deleteDoc, runTransaction, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import type { Goal, GoalTarget } from "../types";
import { me, newRef, now, ref, shortId } from "./core";

/** One line of a goal's history. The newest 60 are kept inside the goal. */
export interface GoalUpdate { id: string; targetId: string; from: number; to: number; note: string; by: string; at: number }
export type GoalDoc = Goal & { history?: GoalUpdate[] };
export type GoalInput = Pick<Goal, "name" | "description" | "ownerIds" | "startDate" | "dueDate" | "color">;
export type TargetInput = Pick<GoalTarget, "name" | "kind" | "start" | "target" | "unit" | "listIds">;
const KEEP = 60;

export async function createGoal(wid: string, input: GoalInput): Promise<string> {
  const r = newRef(wid, "goals");
  await setDoc(r, { ...input, name: input.name.trim(), description: input.description.trim(), targets: [], history: [], archived: false, createdBy: me().uid, createdAt: now() });
  return r.id;
}
export const updateGoal = (wid: string, id: string, patch: Partial<GoalInput & Pick<Goal, "archived">>) => updateDoc(ref(wid, "goals", id), patch);
export const deleteGoal = (wid: string, id: string) => deleteDoc(ref(wid, "goals", id));

/** All targets sit in one array, so every change starts from the saved version. Otherwise two people would undo each other. */
function change(wid: string, id: string, edit: (targets: GoalTarget[], history: GoalUpdate[]) => { targets: GoalTarget[]; history?: GoalUpdate[] }) {
  const r = ref(wid, "goals", id);
  return runTransaction(db, async (tx) => {
    const g = (await tx.get(r)).data() as GoalDoc | undefined;
    if (!g) throw new Error("This goal was deleted.");
    tx.update(r, { ...edit(g.targets, g.history ?? []) });
  });
}
const existing = (targets: GoalTarget[], id: string) => {
  const t = targets.find((x) => x.id === id);
  if (!t) throw new Error("This target was deleted.");
  return t;
};
export async function addTarget(wid: string, goalId: string, input: TargetInput) {
  const t: GoalTarget = { ...input, id: shortId(), name: input.name.trim(), unit: input.unit.trim(), current: input.start };
  await change(wid, goalId, (targets) => ({ targets: [...targets, t] }));
  return t.id;
}
/** Changes what is measured. The kind stays, and so does the value people have reported. */
export const editTarget = (wid: string, goalId: string, id: string, { name, start, target, unit, listIds }: Omit<TargetInput, "kind">) =>
  change(wid, goalId, (targets) => {
    const was = existing(targets, id);
    // Nothing was reported yet if it still stands at the old start.
    const current = was.current === was.start ? start : was.current;
    return { targets: targets.map((t) => (t.id === id ? { ...t, name: name.trim(), start, target, current, unit: unit.trim(), listIds } : t)) };
  });
export const removeTarget = (wid: string, goalId: string, id: string) =>
  change(wid, goalId, (targets, history) => ({ targets: targets.filter((t) => t.id !== id), history: history.filter((h) => h.targetId !== id) }));
export async function reportTarget(wid: string, goalId: string, id: string, value: number, note = "") {
  const entry = { id: shortId(), targetId: id, to: value, note: note.trim(), by: me().uid, at: Date.now() };
  await change(wid, goalId, (targets, history) => {
    const from = existing(targets, id).current;
    return { targets: targets.map((t) => (t.id === id ? { ...t, current: value } : t)), history: [{ ...entry, from }, ...history].slice(0, KEEP) };
  });
}
