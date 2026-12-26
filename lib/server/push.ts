import { createHash } from "node:crypto";
import { FieldValue, Timestamp, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import type { BatchResponse, MulticastMessage } from "firebase-admin/messaging";
import { isQuiet, readPrefs, wantsChat, wantsItem } from "../push/rules";
import type { Channel, Message, Notification, Post, UserPrefs, Workspace } from "../types";
import { adminMessaging, usingEmulators } from "./admin";
import { ApiError } from "./errors";
import { oneLine } from "./templates";

/** Everything the service worker gets. `url` is a path on this site. */
export interface PushMessage { title: string; body: string; url: string; tag: string }
/** The one part of Firebase Messaging that is used, so tests can stand in for it. */
export interface PushClient { sendEachForMulticast(m: MulticastMessage): Promise<BatchResponse> }
export type PushResult = "sent" | "not-found" | "not-a-member" | "no-access" | "turned-off" | "quiet" | "no-device" | "already-sent" | "too-old" | "failed";
interface Options { now?: number; client?: PushClient }
interface Target { uid: string; ref: DocumentReference; token: string; seen: Timestamp }

const MAX_DEVICES = 20;
/** Messages older than this are history: nobody should be alerted about them. */
const FRESH = 15 * 60_000;
const plain = (md: string) => oneLine(md.replace(/@\[([^\]]+)\]\([\w-]+\)/g, "@$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*`~#>]/g, ""), 200);
const tokenKey = (token: string) => createHash("sha256").update(token).digest("hex");

/* ---------- Devices ---------- */

/**
 * Saves this browser for this person, and takes it away from anyone who used the same browser before.
 * `again` means it registered this token earlier. When it is no longer listed, the person "removed" it on purpose,
 * or the token has "expired" (Firebase reported it dead, or someone else had this browser) and it needs a new one.
 */
export async function registerDevice(db: Firestore, uid: string, d: { deviceId: string; token: string; label: string; again?: boolean }, now = Date.now()): Promise<"saved" | "removed" | "expired"> {
  const devices = db.collection(`users/${uid}/devices`);
  const ref = devices.doc(d.deviceId);
  // Knows who holds a token. No browser can read it, and it saves an index over everybody's devices.
  const holderRef = db.doc(`pushTokens/${tokenKey(d.token)}`);
  const result = await db.runTransaction(async (tx) => {
    const [mine, holder] = await tx.getAll(ref, holderRef);
    const before = holder.data() as { uid: string; deviceId: string } | undefined;
    if (d.again && !mine.exists) return before?.uid === uid && before.deviceId === d.deviceId ? "removed" : "expired";
    const old = before && (before.uid !== uid || before.deviceId !== d.deviceId) ? db.doc(`users/${before.uid}/devices/${before.deviceId}`) : null;
    if (old && (await tx.get(old)).data()?.token === d.token) tx.delete(old);
    const last = mine.data()?.token as string | undefined;
    if (last && last !== d.token) tx.delete(db.doc(`pushTokens/${tokenKey(last)}`));
    tx.set(ref, { token: d.token, label: d.label, createdAt: mine.data()?.createdAt ?? now, lastSeenAt: now });
    tx.set(holderRef, { uid, deviceId: d.deviceId });
    return "saved";
  });
  if (result !== "saved") return result;
  const extra = await devices.orderBy("lastSeenAt", "desc").offset(MAX_DEVICES).get();
  await Promise.all(extra.docs.map((x) => x.ref.delete()));
  return result;
}

async function targetsOf(db: Firestore, uids: string[]): Promise<Target[]> {
  const found = await Promise.all(uids.map(async (uid) =>
    (await db.collection(`users/${uid}/devices`).orderBy("lastSeenAt", "desc").limit(MAX_DEVICES).get()).docs
      .map((d) => ({ uid, ref: d.ref, token: d.data().token as string, seen: d.updateTime }))));
  return found.flat().filter((t) => typeof t.token === "string" && t.token);
}

type SendError = { code?: string; message?: string };
/** The browser is gone for good: its registration was withdrawn, or the token was never valid. */
const isDead = (e?: SendError) => /(registration-token-not-registered|invalid-registration-token)$/.test(e?.code ?? "")
  || (/invalid-argument$/.test(e?.code ?? "") && /registration token/i.test(e?.message ?? ""));
function explain(e?: SendError): ApiError {
  const code = e?.code ?? "";
  if (/(mismatched-credential|third-party-auth-error|authentication-error)$/.test(code)) return new ApiError(503, "Firebase refused to send notifications. Check that FIREBASE_SERVICE_ACCOUNT is a current key of this project, and that the Firebase Cloud Messaging API is turned on for it.");
  if (/rate-exceeded$/.test(code)) return new ApiError(503, "Too many notifications were sent at once. Try again in a minute.");
  return new ApiError(503, "The notification service could not be reached. Try again in a minute.");
}

/** Sends to browsers and forgets the ones that no longer exist. Throws only when nothing could be delivered. */
async function deliver(db: Firestore, targets: Target[], msg: PushMessage, client?: PushClient): Promise<number> {
  if (!client && usingEmulators()) {
    const b = db.batch();
    targets.forEach((t) => b.create(db.collection("devOutbox").doc(), { type: "push", to: t.uid, token: t.token, ...msg, createdAt: Date.now() }));
    await b.commit();
    return targets.length;
  }
  const messaging = client ?? adminMessaging();
  // A browser that was closed gets one waiting message per conversation, not all of them.
  const topic: Record<string, string> = msg.tag.startsWith("chat-") ? { Topic: tokenKey(msg.tag).slice(0, 32) } : {};
  let sent = 0;
  let failure: SendError | undefined;
  for (let i = 0; i < targets.length; i += 500) {
    const part = targets.slice(i, i + 500);
    const { responses } = await messaging.sendEachForMulticast({ tokens: part.map((t) => t.token), data: { ...msg }, webpush: { headers: { TTL: "86400", Urgency: "high", ...topic } } });
    await Promise.all(responses.map(async (r, n) => {
      if (r.success) sent++;
      // Skipped when the same browser registered again in the meantime.
      else if (isDead(r.error)) await part[n].ref.delete({ lastUpdateTime: part[n].seen }).then(() => db.doc(`pushTokens/${tokenKey(part[n].token)}`).delete()).catch(() => {});
      else failure = r.error;
    }));
  }
  if (!sent && failure) {
    console.error(`[push] failed: ${failure.code ?? "unknown"}`);
    throw explain(failure);
  }
  return sent;
}

/** Claims `ref` so two requests send once, and gives the claim back when nothing was delivered. */
async function once(db: Firestore, ref: DocumentReference, send: () => Promise<number>): Promise<PushResult> {
  const claimed = await db.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    if (!d.exists || d.data()!.pushedAt) return false;
    tx.update(ref, { pushedAt: Date.now() });
    return true;
  });
  if (!claimed) return "already-sent";
  try {
    return (await send()) ? "sent" : "no-device";
  } catch (e) {
    await ref.update({ pushedAt: FieldValue.delete() }).catch(() => {});
    throw e;
  }
}

async function prefsOf(db: Firestore, uids: string[]): Promise<Map<string, UserPrefs>> {
  const docs = uids.length ? await db.getAll(...uids.map((id) => db.doc(`users/${id}`))) : [];
  return new Map(docs.map((d) => [d.id, readPrefs(d.data()?.prefs)]));
}

/* ---------- Inbox items ---------- */

/** The people who can open what an inbox item links to, or null when that is the whole workspace. */
async function audience(wsRef: DocumentReference, href: string): Promise<string[] | null> {
  let channelId = /^chat\/([\w-]+)/.exec(href)?.[1];
  const postId = /^planner\?post=([\w-]+)/.exec(href)?.[1];
  if (postId) {
    const post = (await wsRef.collection("posts").doc(postId).get()).data() as Post | undefined;
    if (!post) return [];
    if (post.status !== "published" || !post.channelId) return null;
    channelId = post.channelId;
  }
  if (!channelId) return null;
  const channel = (await wsRef.collection("channels").doc(channelId).get()).data() as Channel | undefined;
  if (!channel) return postId ? null : [];
  return channel.private ? channel.memberIds : null;
}

/**
 * Pushes inbox items that already exist, each at most once. `actorId` is the person asking: they must have caused
 * the items. The scheduled job leaves it out. One failed item never stops the others.
 */
export async function pushNotifications(db: Firestore, workspaceId: string, ids: string[], { actorId, now = Date.now(), client }: Options & { actorId?: string } = {}): Promise<PushResult[]> {
  if (!ids.length) return [];
  const wsRef = db.doc(`workspaces/${workspaceId}`);
  const [wsSnap, ...snaps] = await db.getAll(wsRef, ...ids.map((id) => wsRef.collection("notifications").doc(id)));
  const ws = wsSnap.data() as Workspace | undefined;
  if (!ws || (actorId && !ws.memberIds.includes(actorId))) throw new ApiError(403, "You are not a member of this workspace.");
  const items = snaps.map((s) => ({ ...s.data(), id: s.id, exists: s.exists }) as Notification & { exists: boolean; pushedAt?: number });
  const prefs = await prefsOf(db, [...new Set(items.filter((n) => n.exists).map((n) => n.recipientId))]);
  const seenBy = new Map<string, Promise<string[] | null>>();
  return Promise.all(items.map(async (n, i): Promise<PushResult> => {
    if (!n.exists || (actorId && (n.actorId !== actorId || n.recipientId === actorId))) return "not-found";
    const uid = n.recipientId;
    if (!ws.memberIds.includes(uid)) return "not-a-member";
    if (n.pushedAt) return "already-sent";
    const mine = prefs.get(uid)!;
    if (!wantsItem(mine, n)) return "turned-off";
    if (isQuiet(mine.quiet, now)) return "quiet";
    try {
      if (!seenBy.has(n.href)) seenBy.set(n.href, audience(wsRef, n.href));
      const people = await seenBy.get(n.href)!;
      if (people && !people.includes(uid)) return "no-access";
      const targets = await targetsOf(db, [uid]);
      if (!targets.length) return "no-device";
      const path = /^[\w-]+(\/[\w-]+)*(\?[\w=&-]*)?$/.test(n.href) ? n.href : "inbox";
      return await once(db, snaps[i].ref, () => deliver(db, targets, { title: oneLine(n.title, 120), body: plain(n.body ?? ""), url: `/w/${workspaceId}/${path}`, tag: n.id }, client));
    } catch (e) {
      console.error(`[push] notification not sent: ${e instanceof Error ? e.message : e}`);
      return "failed";
    }
  }));
}

/* ---------- Chat ---------- */

/** Alerts the people in a channel about a new message. Those who already get an inbox item for it are left out. */
export async function pushChatMessage(db: Firestore, uid: string, at: { workspaceId: string; channelId: string; messageId: string; replyId?: string }, { now = Date.now(), client }: Options = {}): Promise<PushResult> {
  const wsRef = db.doc(`workspaces/${at.workspaceId}`);
  const channelRef = wsRef.collection("channels").doc(at.channelId);
  const messageRef = channelRef.collection("messages").doc(at.messageId);
  const ref = at.replyId ? messageRef.collection("replies").doc(at.replyId) : messageRef;
  const [wsSnap, channelSnap, messageSnap, snap, sender] = await db.getAll(wsRef, channelRef, messageRef, ref, wsRef.collection("members").doc(uid));
  const ws = wsSnap.data() as Workspace | undefined;
  if (!ws?.memberIds.includes(uid)) throw new ApiError(403, "You are not a member of this workspace.");
  const channel = channelSnap.data() as Channel | undefined;
  const message = snap.data() as (Omit<Message, "createdAt"> & { createdAt: Timestamp; pushedAt?: number }) | undefined;
  if (!channel || (channel.private && !channel.memberIds.includes(uid)) || !messageSnap.exists || message?.authorId !== uid) throw new ApiError(404, "This message does not exist.");
  if (message.pushedAt) return "already-sent";
  if (!(message.createdAt instanceof Timestamp) || now - message.createdAt.toMillis() > FRESH) return "too-old";

  const dm = channel.type === "dm";
  const others = channel.memberIds.filter((id) => id !== uid && ws.memberIds.includes(id));
  const prefs = await prefsOf(db, others);
  const mentions = Array.isArray(message.mentions) ? message.mentions : [];
  const wanted = others.filter((id) => {
    const mine = prefs.get(id)!;
    const item = mentions.includes(id) ? "mention" : at.replyId && messageSnap.data()!.authorId === id ? "chat" : null;
    return !(item && wantsItem(mine, { kind: item, href: "chat/" })) && wantsChat(mine, dm) && !isQuiet(mine.quiet, now);
  });
  const targets = await targetsOf(db, wanted);
  if (!targets.length) return wanted.length ? "no-device" : "turned-off";
  const name = oneLine(String(sender.data()?.name ?? "A teammate"), 60);
  return once(db, ref, () => deliver(db, targets, {
    title: `${name}${at.replyId ? " replied" : ""}${dm ? "" : ` in #${channel.name}`}`, body: plain(message.text),
    url: `/w/${at.workspaceId}/chat/${at.channelId}${at.replyId ? `?thread=${at.messageId}` : ""}`, tag: `chat-${at.channelId}`,
  }, client));
}

/** To one of the person's own browsers, whatever their choices are. */
export async function pushTest(db: Firestore, uid: string, deviceId: string, workspaceId: string, client?: PushClient) {
  const target = (await targetsOf(db, [uid])).find((t) => t.ref.id === deviceId);
  if (!target) throw new ApiError(404, "This browser is not registered any more. Turn notifications off and on again.");
  // Not a link to the settings page: nothing pops up about the page someone is looking at.
  const sent = await deliver(db, [target], { title: "Notifications work", body: "This is what a notification from GM Updates looks like.", url: `/w/${workspaceId}/inbox`, tag: `test-${Date.now()}` }, client);
  if (!sent) throw new ApiError(410, "This browser’s registration has expired. Turn notifications off and on again.");
}

/** What a scheduled job wrote, collected inside its transaction and pushed after it. */
export interface JobPushes { notes?: string[]; messages?: { authorId: string; channelId: string; messageId: string }[] }
/** Never throws: the work is already saved, and a missed alert must not repeat or stop it. */
export async function pushFromJob(db: Firestore, workspaceId: string, { notes = [], messages = [] }: JobPushes, now: number) {
  const failed = (e: unknown) => console.error(`[jobs] push not sent: ${e instanceof Error ? e.message : e}`);
  await pushNotifications(db, workspaceId, notes, { now }).catch(failed);
  for (const { authorId, ...m } of messages) await pushChatMessage(db, authorId, { workspaceId, ...m }, { now }).catch(failed);
}
