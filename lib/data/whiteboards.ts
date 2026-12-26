import { collection, doc, getDocs, setDoc, updateDoc, writeBatch, type DocumentData, type DocumentReference } from "firebase/firestore";
import { db } from "../firebase";
import type { BoardItem } from "../types";
import { me, newRef, now, ref } from "./core";

export const itemsCol = (wid: string, bid: string) => collection(ref(wid, "boards", bid), "items");
export const newItemId = (wid: string, bid: string) => doc(itemsCol(wid, bid)).id;

/** Firestore takes up to 500 writes in one batch. */
const CHUNK = 400;
type Write = { ref: DocumentReference; set?: DocumentData; update?: DocumentData };
async function writeAll(writes: Write[]) {
  const batches = [];
  for (let i = 0; i < writes.length; i += CHUNK) {
    const b = writeBatch(db);
    for (const w of writes.slice(i, i + CHUNK)) {
      if (w.set) b.set(w.ref, w.set);
      else if (w.update) b.update(w.ref, w.update);
      else b.delete(w.ref);
    }
    batches.push(b.commit());
  }
  await Promise.all(batches);
}

export async function createBoard(wid: string, name: string) {
  const r = newRef(wid, "boards");
  await setDoc(r, { name: name.trim().slice(0, 200), createdBy: me().uid, createdAt: now(), updatedAt: now() });
  return r.id;
}
export const renameBoard = (wid: string, id: string, name: string) => updateDoc(ref(wid, "boards", id), { name: name.trim(), updatedAt: now() });
export const touchBoard = (wid: string, id: string) => updateDoc(ref(wid, "boards", id), { updatedAt: now() });

export async function duplicateBoard(wid: string, id: string, name: string) {
  const uid = me().uid;
  const from = await getDocs(itemsCol(wid, id));
  const copy = await createBoard(wid, name);
  // The copies keep their ids, so arrows stay attached.
  await writeAll(from.docs.map((d) => ({ ref: doc(itemsCol(wid, copy), d.id), set: { ...d.data(), createdBy: uid } })));
  return copy;
}
/** The items go first: if this stops halfway, the board is still listed and can be deleted again. */
export async function deleteBoard(wid: string, id: string) {
  const items = await getDocs(itemsCol(wid, id));
  await writeAll(items.docs.map((d) => ({ ref: d.ref })));
  await writeAll([{ ref: ref(wid, "boards", id) }]);
}

export type ItemPatch = Partial<Omit<BoardItem, "id">>;
export type ItemWrite = { id: string; kind: "create" | "update"; data: ItemPatch } | { id: string; kind: "delete" };
export const saveItems = (wid: string, bid: string, writes: ItemWrite[]) =>
  writeAll(writes.map((w) => ({ ref: doc(itemsCol(wid, bid), w.id), ...(w.kind === "create" ? { set: w.data } : w.kind === "update" ? { update: w.data } : {}) })));
