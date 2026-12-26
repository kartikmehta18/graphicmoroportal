import { getDocs, query, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import type { Doc } from "../types";
import { col, me, newRef, now, ref } from "./core";

export async function createDocument(wid: string, input: Partial<Pick<Doc, "title" | "parentId" | "spaceId" | "content">> = {}) {
  const uid = me().uid;
  const r = newRef(wid, "docs");
  await setDoc(r, { title: "", content: "", parentId: null, spaceId: null, ...input, order: Date.now(), createdBy: uid, updatedBy: uid, createdAt: now(), updatedAt: now() });
  return r.id;
}
export const updateDocument = (wid: string, id: string, patch: Partial<Pick<Doc, "title" | "content" | "parentId" | "spaceId" | "order">>) =>
  updateDoc(ref(wid, "docs", id), { ...patch, updatedBy: me().uid, updatedAt: now() });
/** Pages nested under it move up one level. */
export async function deleteDocument(wid: string, d: Doc) {
  const kids = await getDocs(query(col(wid, "docs"), where("parentId", "==", d.id)));
  const b = writeBatch(db);
  kids.docs.forEach((k) => b.update(k.ref, { parentId: d.parentId }));
  b.delete(ref(wid, "docs", d.id));
  await b.commit();
}
