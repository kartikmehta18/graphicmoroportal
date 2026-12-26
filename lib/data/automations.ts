import { deleteDoc, updateDoc, writeBatch } from "firebase/firestore";
import type { Draft } from "../automation/describe";
import { db } from "../firebase";
import { col, me, newRef, now, ref } from "./core";

export const automationsCol = (wid: string) => col(wid, "automations");
export async function createAutomation(wid: string, input: Draft) {
  const r = newRef(wid, "automations");
  const b = writeBatch(db);
  b.set(r, { ...input, name: input.name.trim(), createdBy: me().uid, createdAt: now() });
  await b.commit();
  return r.id;
}
export const updateAutomation = (wid: string, id: string, patch: Partial<Draft>) =>
  updateDoc(ref(wid, "automations", id), { ...patch, ...(patch.name === undefined ? {} : { name: patch.name.trim() }) });
export const deleteAutomation = (wid: string, id: string) => deleteDoc(ref(wid, "automations", id));
