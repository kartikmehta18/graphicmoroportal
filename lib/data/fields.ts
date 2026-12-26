import { arrayRemove, arrayUnion, deleteDoc, deleteField, doc, getDocs, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import type { CustomField, FieldValue, Task } from "../types";
import { col, me, newRef, now, ref } from "./core";

export type FieldInput = Pick<CustomField, "name" | "type" | "options" | "currency" | "spaceId">;

export async function createField(wid: string, input: FieldInput) {
  const r = newRef(wid, "fields");
  const b = writeBatch(db);
  b.set(r, { ...input, name: input.name.trim(), order: Date.now(), createdBy: me().uid, createdAt: now() });
  await b.commit();
  return r.id;
}
/** The type is fixed once a field exists, because saved values depend on it. */
export const updateField = (wid: string, id: string, patch: Partial<Omit<FieldInput, "type">>) => updateDoc(ref(wid, "fields", id), patch);
/** Values stay on the tasks, where nothing reads them any more. */
export const removeField = (wid: string, id: string) => deleteDoc(ref(wid, "fields", id));
export async function orderFields(wid: string, plan: { id: string; order: number }[]) {
  const b = writeBatch(db);
  plan.forEach((p) => b.update(ref(wid, "fields", p.id), { order: p.order }));
  await b.commit();
}

async function write(wid: string, taskId: string, fieldId: string, value: unknown, activity: string, extra: Partial<Task> = {}) {
  const b = writeBatch(db);
  const task = ref(wid, "tasks", taskId);
  // Only this one key, so people filling in different fields never overwrite each other.
  b.update(task, { ...extra, [`custom.${fieldId}`]: value, updatedAt: now() });
  b.set(doc(task, "activity", newRef(wid, "tasks").id), { actorId: me().uid, text: activity, createdAt: now() });
  await b.commit();
}
/** null empties the field. */
export const setFieldValue = (wid: string, taskId: string, fieldId: string, value: FieldValue, activity: string, extra?: Partial<Task>) =>
  write(wid, taskId, fieldId, value === null ? deleteField() : value, activity, extra);
/** Adds or takes out one choice or person and leaves the rest as they are. */
export const toggleFieldItem = (wid: string, taskId: string, fieldId: string, item: string, on: boolean, activity: string) =>
  write(wid, taskId, fieldId, on ? arrayUnion(item) : arrayRemove(item), activity);

/** Ids of the fields that belong to some other space, whose values a task loses when it moves to `spaceId`. */
export async function foreignFields(wid: string, spaceId: string): Promise<string[]> {
  const all = await getDocs(col(wid, "fields"));
  return all.docs.filter((d) => { const own = d.data().spaceId; return !!own && own !== spaceId; }).map((d) => d.id);
}
export const withoutFields = (custom: Task["custom"], ids: string[]) =>
  Object.fromEntries(ids.filter((id) => custom && id in custom).map((id) => [`custom.${id}`, deleteField()]));
