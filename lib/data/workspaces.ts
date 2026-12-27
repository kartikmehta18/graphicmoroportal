import { arrayRemove, arrayUnion, deleteDoc, deleteField, doc, getDoc, getDocs, query, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import type { User } from "firebase/auth";
import { db } from "../firebase";
import type { ClearCounts, ClearKind } from "../clear-kinds";
import { COLORS, defaultStatuses } from "../constants";
import { DEFAULT_PREFS, type Day, type Invite, type Member, type Role, type UpdateReminder, type UserPrefs, type Workspace } from "../types";
import { callApi, col, me, newRef, now, ref, wsRef } from "./core";

const memberFrom = (u: User) => ({
  name: u.displayName || u.email?.split("@")[0] || "Teammate",
  email: (u.email ?? "").toLowerCase(),
  photoURL: u.photoURL ?? null,
});

/** Creates or refreshes the private profile after sign-in. */
export async function ensureProfile(u: User) {
  const r = doc(db, "users", u.uid);
  const snap = await getDoc(r);
  if (snap.exists()) await updateDoc(r, memberFrom(u));
  else await setDoc(r, { ...memberFrom(u), prefs: DEFAULT_PREFS, lastWorkspaceId: null, createdAt: now() });
}
export const savePrefs = (prefs: UserPrefs) => updateDoc(doc(db, "users", me().uid), { prefs });
export const rememberWorkspace = (wid: string | null) => updateDoc(doc(db, "users", me().uid), { lastWorkspaceId: wid });

/** New workspace with a starter space, list and #general channel. Returns its id. */
export async function createWorkspace(name: string): Promise<string> {
  const u = me();
  const w = doc(db, "workspaces", crypto.randomUUID().replaceAll("-", "").slice(0, 20));
  // The workspace has to exist before the rules can check membership for what goes inside it.
  const first = writeBatch(db);
  first.set(w, {
    name: name.trim(), color: COLORS[0], ownerId: u.uid, memberIds: [u.uid], roles: { [u.uid]: "owner" },
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, digestHour: 9, digestEnabled: true, createdAt: now(),
  });
  first.set(ref(w.id, "members", u.uid), { ...memberFrom(u), title: "", joinedAt: now() });
  await first.commit();

  const b = writeBatch(db);
  const space = newRef(w.id, "spaces");
  b.set(space, { name: "Team space", color: COLORS[0], statuses: defaultStatuses(), order: 1, createdBy: u.uid, createdAt: now() });
  b.set(newRef(w.id, "lists"), { spaceId: space.id, folderId: null, name: "Tasks", description: "", order: 1, createdBy: u.uid });
  b.set(newRef(w.id, "channels"), {
    type: "channel", name: "general", topic: "Team-wide news and conversation", private: false, memberIds: [u.uid],
    createdBy: u.uid, createdAt: now(), lastMessageAt: null, lastMessageBy: null,
  });
  b.update(doc(db, "users", u.uid), { lastWorkspaceId: w.id });
  await b.commit();
  return w.id;
}
export const updateWorkspace = (wid: string, patch: Partial<Pick<Workspace, "name" | "color" | "timezone" | "digestHour" | "digestEnabled">>) =>
  updateDoc(wsRef(wid), patch);

/** Admins only. */
export const saveUpdateReminder = (wid: string, r: UpdateReminder) =>
  callApi("/api/workspace/reminder", { workspaceId: wid, enabled: r.enabled, time: r.time, days: r.days });
/** Admins only. Sends the reminder to yourself. The texts say why one of the two did not work; null means it did. */
export const testUpdateReminder = (wid: string) => callApi<{ email: string | null; notification: string | null }>("/api/workspace/reminder/test", { workspaceId: wid });
export const runDueWork = (wid: string) => callApi("/api/workspace/due", { workspaceId: wid });

export interface ClearRequest { from: Day | null; to: Day; kinds: ClearKind[] }
/** Owner only. How many items clearing would delete. */
export const countOldData = (wid: string, r: ClearRequest) =>
  callApi<{ counts: ClearCounts }>("/api/workspace/clear", { workspaceId: wid, ...r, action: "count" }).then((x) => x.counts);
/** Owner only. The server deletes for a few seconds at a time; this asks until nothing is left. `onProgress` gets the total so far. */
export async function clearOldData(wid: string, r: ClearRequest, onProgress: (deleted: number) => void): Promise<void> {
  let total = 0;
  for (;;) {
    const { deleted, done } = await callApi<{ deleted: ClearCounts; done: boolean }>("/api/workspace/clear", { workspaceId: wid, ...r, action: "delete" });
    total += Object.values(deleted).reduce((a, b) => a + b, 0);
    onProgress(total);
    if (done) return;
  }
}
/** Owner only. The server removes everything inside, which the rules do not let a browser do. */
export const deleteWorkspace = (wid: string, confirmName: string) => callApi("/api/workspace/delete", { workspaceId: wid, confirmName });

/** Saves the invitation, then emails it. `emailed` is false when the email could not be sent; the invite still works. */
export async function inviteMember(ws: Workspace, email: string, role: Invite["role"]): Promise<{ emailed: boolean; reason?: string }> {
  const u = me();
  const id = email.trim().toLowerCase();
  await setDoc(ref(ws.id, "invites", id), {
    email: id, role, workspaceId: ws.id, workspaceName: ws.name, invitedBy: u.uid,
    invitedByName: memberFrom(u).name, createdAt: now(),
  });
  try {
    await callApi("/api/email/invite", { workspaceId: ws.id, email: id });
    return { emailed: true };
  } catch (e) {
    return { emailed: false, reason: e instanceof Error ? e.message : undefined };
  }
}
export const cancelInvite = (wid: string, email: string) => deleteDoc(ref(wid, "invites", email));
export const inviteLink = (wid: string) => `${window.location.origin}/join/${wid}`;

export async function getMyInvite(wid: string): Promise<Invite | null> {
  const snap = await getDoc(ref(wid, "invites", (me().email ?? "").toLowerCase()));
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as Invite) : null;
}
export async function acceptInvite(invite: Pick<Invite, "workspaceId" | "role">) {
  const u = me();
  const wid = invite.workspaceId;
  const b = writeBatch(db);
  b.update(wsRef(wid), { memberIds: arrayUnion(u.uid), [`roles.${u.uid}`]: invite.role });
  b.set(ref(wid, "members", u.uid), { ...memberFrom(u), title: "", joinedAt: now() });
  b.delete(ref(wid, "invites", (u.email ?? "").toLowerCase()));
  b.update(doc(db, "users", u.uid), { lastWorkspaceId: wid });
  await b.commit();
  // Without this, new people would see no unread marks for team news. Joining has already worked if it fails.
  try {
    const open = await getDocs(query(col(wid, "channels"), where("private", "==", false)));
    const general = open.docs.find((d) => d.data().name === "general");
    if (general) await updateDoc(general.ref, { memberIds: arrayUnion(u.uid) });
  } catch (e) { console.warn("Could not join #general", e); }
}
export const declineInvite = (wid: string) => deleteDoc(ref(wid, "invites", (me().email ?? "").toLowerCase()));

export const setRole = (wid: string, uid: string, role: Exclude<Role, "owner">) => updateDoc(wsRef(wid), { [`roles.${uid}`]: role });
/** Also used for leaving a workspace. */
export async function removeMember(wid: string, uid: string) {
  // The profile goes first: after the workspace update, someone leaving has no access left.
  const b = writeBatch(db);
  b.delete(ref(wid, "members", uid));
  b.update(wsRef(wid), { memberIds: arrayRemove(uid), [`roles.${uid}`]: deleteField() });
  await b.commit();
}
export const updateMyMember = (wid: string, patch: Partial<Pick<Member, "name" | "title">>) => updateDoc(ref(wid, "members", me().uid), patch);
