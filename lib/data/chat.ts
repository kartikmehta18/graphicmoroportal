import { arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc, getDocFromCache, increment, setDoc, Timestamp, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import type { Channel, Message } from "../types";
import { callApi, me, newRef, now, ref } from "./core";
import { notify } from "./notifications";

export const messagesCol = (wid: string, cid: string) => collection(ref(wid, "channels", cid), "messages");
export const repliesCol = (wid: string, cid: string, mid: string) => collection(messagesCol(wid, cid), mid, "replies");

export async function createChannel(wid: string, input: { name: string; topic: string; private: boolean; memberIds: string[] }) {
  const uid = me().uid;
  const r = newRef(wid, "channels");
  await setDoc(r, {
    type: "channel", name: input.name.trim().toLowerCase().replace(/\s+/g, "-"), topic: input.topic.trim(), private: input.private,
    memberIds: [...new Set([uid, ...input.memberIds])], createdBy: uid, createdAt: now(), lastMessageAt: null, lastMessageBy: null,
  });
  return r.id;
}
/** Opens the one direct-message channel shared with this person, creating it the first time. */
export async function openDm(wid: string, otherId: string, known: Channel[]) {
  const uid = me().uid;
  const id = `dm_${[uid, otherId].sort().join("_")}`;
  if (!known.some((c) => c.id === id)) {
    const memberIds = [uid, otherId].sort();
    await setDoc(ref(wid, "channels", id), {
      type: "dm", name: "", topic: "", private: true, memberIds, createdBy: uid, createdAt: now(), lastMessageAt: null, lastMessageBy: null,
    }).catch(async (e) => {
      // The other person may have created it a moment ago.
      if (!(await getDoc(ref(wid, "channels", id))).exists()) throw e;
    });
  }
  return id;
}
export const updateChannel = (wid: string, cid: string, patch: Partial<Pick<Channel, "name" | "topic">>) => updateDoc(ref(wid, "channels", cid), patch);
export const setChannelMember = (wid: string, cid: string, uid: string, on: boolean) =>
  updateDoc(ref(wid, "channels", cid), { memberIds: on ? arrayUnion(uid) : arrayRemove(uid) });
/** The server also removes the messages. Left behind, they could be read by anyone who makes a channel with the same id. */
export const deleteChannel = (wid: string, cid: string) => callApi("/api/channel/delete", { workspaceId: wid, channelId: cid });

const blank = { reactions: {}, editedAt: null };
/** Alerts the others in the channel. The message is already sent, so a failure here is only logged. */
export function pushChat(wid: string, channel: Pick<Channel, "id" | "memberIds">, messageId: string, replyId?: string) {
  if (!channel.memberIds.some((id) => id !== me().uid)) return;
  void callApi("/api/push/chat", { workspaceId: wid, channelId: channel.id, messageId, ...(replyId ? { replyId } : {}) }).catch((e) => console.warn("Nobody was alerted about this message", e));
}
export async function sendMessage(wid: string, channel: Channel, text: string, mentions: string[]) {
  const u = me();
  const b = writeBatch(db);
  const r = doc(messagesCol(wid, channel.id));
  b.set(r, { ...blank, authorId: u.uid, text: text.trim(), mentions, replyCount: 0, lastReplyAt: null, postId: null, createdAt: now() });
  b.update(ref(wid, "channels", channel.id), { lastMessageAt: now(), lastMessageBy: u.uid });
  await b.commit();
  pushChat(wid, channel, r.id);
  await pingMentions(wid, channel, text, mentions);
}
export async function sendReply(wid: string, channel: Channel, parent: Message, text: string, mentions: string[]) {
  const u = me();
  const b = writeBatch(db);
  const r = doc(repliesCol(wid, channel.id, parent.id));
  b.set(r, { ...blank, authorId: u.uid, text: text.trim(), mentions, createdAt: now() });
  b.update(doc(messagesCol(wid, channel.id), parent.id), { replyCount: increment(1), lastReplyAt: now() });
  await b.commit();
  pushChat(wid, channel, parent.id, r.id);
  // Someone who left a private channel must not get what is written there, also when it answers them.
  if (!mentions.includes(parent.authorId) && (!channel.private || channel.memberIds.includes(parent.authorId))) {
    void notify(wid, { recipientIds: [parent.authorId], kind: "chat", title: `${u.displayName ?? "A teammate"} replied to you`, body: text, href: `chat/${channel.id}?thread=${parent.id}` });
  }
  await pingMentions(wid, channel, text, mentions, parent.id);
}
async function pingMentions(wid: string, channel: Channel, text: string, mentions: string[], threadId?: string) {
  // People outside a private channel must not learn what was said in it.
  const ids = channel.private ? mentions.filter((id) => channel.memberIds.includes(id)) : mentions;
  const where = channel.type === "dm" ? "a direct message" : `#${channel.name}`;
  void notify(wid, { recipientIds: ids, kind: "mention", title: `${me().displayName ?? "A teammate"} mentioned you in ${where}`, body: text, href: `chat/${channel.id}${threadId ? `?thread=${threadId}` : ""}` });
}

const target = (wid: string, cid: string, mid: string, replyId?: string) =>
  replyId ? doc(repliesCol(wid, cid, mid), replyId) : doc(messagesCol(wid, cid), mid);
export const editMessage = (wid: string, cid: string, mid: string, text: string, replyId?: string) =>
  updateDoc(target(wid, cid, mid, replyId), { text: text.trim(), editedAt: Date.now() });
export async function deleteMessage(wid: string, cid: string, mid: string, replyId?: string) {
  if (!replyId) return deleteDoc(target(wid, cid, mid));
  const b = writeBatch(db);
  b.delete(target(wid, cid, mid, replyId));
  // Skipped when the message above it is gone, so the reply can still be deleted.
  if ((await getDoc(target(wid, cid, mid))).exists()) b.update(target(wid, cid, mid), { replyCount: increment(-1) });
  await b.commit();
}
export const toggleReaction = (wid: string, cid: string, m: Pick<Message, "id" | "reactions">, emoji: string, replyId?: string) => {
  const uid = me().uid;
  const on = !(m.reactions[emoji] ?? []).includes(uid);
  return updateDoc(target(wid, cid, m.id, replyId), { [`reactions.${emoji}`]: on ? arrayUnion(uid) : arrayRemove(uid) });
};
/** Uses the time of the newest message when this computer's clock is behind, or the channel would stay unread. */
export async function markChannelRead(wid: string, cid: string) {
  const c = await getDocFromCache(ref(wid, "channels", cid)).catch(() => null);
  const last = c?.data({ serverTimestamps: "estimate" })?.lastMessageAt;
  await setDoc(ref(wid, "reads", me().uid), { channels: { [cid]: Math.max(Date.now(), last instanceof Timestamp ? last.toMillis() : 0) } }, { merge: true });
}
