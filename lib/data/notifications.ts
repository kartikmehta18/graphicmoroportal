import { deleteDoc, getDoc, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import type { Notification, NotificationKind } from "../types";
import { callApi, me, newRef, now, ref, wsRef } from "./core";

export interface NotifyInput {
  recipientIds: string[];
  kind: NotificationKind;
  title: string;
  body?: string;
  href: string;
  /** Names the event, so doing it again never adds a second item for the same person. */
  key?: string;
}

/**
 * Adds an inbox item for each recipient (never for yourself) and asks the server to push and email it.
 * It never throws: a failed notification must not undo the action that caused it.
 */
export async function notify(wid: string, input: NotifyInput): Promise<void> {
  const actorId = me().uid;
  const recipients = [...new Set(input.recipientIds)].filter((id) => id && id !== actorId);
  const failed = (e: unknown) => { console.warn("Notification was not fully delivered", e); return null; };
  const ids = (await Promise.all(
    recipients.map(async (recipientId) => {
      try {
        const r = input.key ? ref(wid, "notifications", `${input.key}_${recipientId}`) : newRef(wid, "notifications");
        await setDoc(r, {
          recipientId, actorId, kind: input.kind, title: input.title.slice(0, 200),
          body: (input.body ?? "").slice(0, 500), href: input.href, read: false, createdAt: now(),
        });
        return r.id;
      } catch (e) {
        // The rules refuse to write the same item twice.
        return input.key && (e as { code?: string }).code === "permission-denied" ? null : failed(e);
      }
    }),
  )).filter((id) => id !== null);
  // One request covers everybody's browsers. Emails go out on their own, so either works without the other.
  const calls: Promise<unknown>[] = [];
  for (let i = 0; i < ids.length; i += 50) calls.push(callApi("/api/push/notification", { workspaceId: wid, notificationIds: ids.slice(i, i + 50) }));
  if (input.kind === "assigned" || input.kind === "mention") ids.forEach((id) => calls.push(callApi("/api/email/notification", { workspaceId: wid, notificationId: id })));
  await Promise.all(calls.map((c) => c.catch(failed)));
}
/** Tells the whole team, or only `among` (the members of a private channel). Never throws. */
export async function notifyTeam(wid: string, input: Omit<NotifyInput, "recipientIds">, among?: string[]): Promise<void> {
  try {
    const team = ((await getDoc(wsRef(wid))).data()?.memberIds ?? []) as string[];
    await notify(wid, { ...input, recipientIds: among ? team.filter((id) => among.includes(id)) : team });
  } catch (e) {
    console.warn("The team was not notified", e);
  }
}
export const setNotificationRead = (wid: string, id: string, read: boolean) => updateDoc(ref(wid, "notifications", id), { read });
export const deleteNotification = (wid: string, id: string) => deleteDoc(ref(wid, "notifications", id));
export async function markAllRead(wid: string, items: Notification[]) {
  const unread = items.filter((n) => !n.read);
  for (let i = 0; i < unread.length; i += 400) {
    const b = writeBatch(db);
    unread.slice(i, i + 400).forEach((n) => b.update(ref(wid, "notifications", n.id), { read: true }));
    await b.commit();
  }
}
