import { getDocs, query, updateDoc, where, writeBatch, type DocumentReference } from "firebase/firestore";
import { db } from "../firebase";
import { defaultStatuses } from "../constants";
import type { Folder, Space, TaskList } from "../types";
import { col, me, newRef, now, ref } from "./core";

async function add(wid: string, name: "spaces" | "folders" | "lists", data: object) {
  const r = newRef(wid, name);
  const b = writeBatch(db);
  b.set(r, { ...data, order: Date.now(), createdBy: me().uid, createdAt: now() });
  await b.commit();
  return r.id;
}
async function deleteAll(refs: DocumentReference[]) {
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db);
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
  }
}
const refsWhere = async (wid: string, name: "tasks" | "lists" | "folders", field: string, value: string) =>
  (await getDocs(query(col(wid, name), where(field, "==", value)))).docs.map((d) => d.ref);

/** Creates the space with a first list, so there is somewhere to add tasks. Returns both ids. */
export async function createSpace(wid: string, name: string, color: string) {
  const spaceId = await add(wid, "spaces", { name: name.trim(), color, statuses: defaultStatuses() });
  const listId = await createList(wid, { spaceId, folderId: null, name: "Tasks" });
  return { spaceId, listId };
}
export const updateSpace = (wid: string, id: string, patch: Partial<Pick<Space, "name" | "color" | "statuses" | "order">>) => updateDoc(ref(wid, "spaces", id), patch);
export async function deleteSpace(wid: string, id: string) {
  const inner = await Promise.all([refsWhere(wid, "tasks", "spaceId", id), refsWhere(wid, "lists", "spaceId", id), refsWhere(wid, "folders", "spaceId", id)]);
  await deleteAll([...inner.flat(), ref(wid, "spaces", id)]);
}

export const createFolder = (wid: string, spaceId: string, name: string) => add(wid, "folders", { spaceId, name: name.trim() });
export const updateFolder = (wid: string, id: string, patch: Partial<Pick<Folder, "name" | "order">>) => updateDoc(ref(wid, "folders", id), patch);
/** Lists inside move up to the space; no tasks are lost. */
export async function deleteFolder(wid: string, id: string) {
  const lists = await refsWhere(wid, "lists", "folderId", id);
  const b = writeBatch(db);
  lists.forEach((r) => b.update(r, { folderId: null }));
  b.delete(ref(wid, "folders", id));
  await b.commit();
}

export const createList = (wid: string, input: Pick<TaskList, "spaceId" | "folderId" | "name">) =>
  add(wid, "lists", { ...input, name: input.name.trim(), description: "" });
export const updateList = (wid: string, id: string, patch: Partial<Pick<TaskList, "name" | "description" | "order" | "folderId">>) => updateDoc(ref(wid, "lists", id), patch);
export async function deleteList(wid: string, id: string) {
  await deleteAll([...(await refsWhere(wid, "tasks", "listId", id)), ref(wid, "lists", id)]);
}
