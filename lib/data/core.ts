import { collection, doc, getDoc, getDocFromCache, serverTimestamp, writeBatch, type DocumentReference } from "firebase/firestore";
import { auth, db } from "../firebase";

export type WorkspaceCollection =
  | "members" | "invites" | "spaces" | "folders" | "lists" | "tasks" | "channels" | "reads"
  | "updates" | "posts" | "docs" | "timeEntries" | "notifications"
  | "fields" | "templates" | "automations" | "forms" | "goals" | "dashboards" | "boards";

export const wsRef = (wid: string) => doc(db, "workspaces", wid);
export const col = (wid: string, name: WorkspaceCollection) => collection(db, "workspaces", wid, name);
export const ref = (wid: string, name: WorkspaceCollection, id: string) => doc(db, "workspaces", wid, name, id);
export const newRef = (wid: string, name: WorkspaceCollection) => doc(col(wid, name));
export const now = serverTimestamp;

export function me() {
  const u = auth.currentUser;
  if (!u) throw new Error("You are signed out. Sign in and try again.");
  return u;
}
/** The open page listens to the workspace, so this normally costs nothing. The rules decide; this only avoids asking for what they refuse. */
export async function amAdmin(wid: string): Promise<boolean> {
  const w = await getDocFromCache(wsRef(wid)).catch(() => getDoc(wsRef(wid)));
  return ["owner", "admin"].includes(w.data()?.roles?.[me().uid]);
}
/** Firestore takes up to 500 writes at once. */
export async function deleteAll(refs: DocumentReference[]) {
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db);
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
  }
}
export const shortId = () => crypto.randomUUID().slice(0, 8);

/** Calls one of our API routes as the signed-in user. */
export async function callApi<T = { ok: true }>(path: string, body: unknown): Promise<T> {
  const token = await me().getIdToken();
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json as T;
}
