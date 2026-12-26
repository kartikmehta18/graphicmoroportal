import { deleteDoc, doc, runTransaction, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import type { Channel, Post } from "../types";
import { me, newRef, now, ref } from "./core";
import { messagesCol } from "./chat";
import { notifyTeam } from "./notifications";

export type PostInput = Pick<Post, "title" | "body" | "platforms" | "status" | "scheduledAt" | "channelId" | "ownerId" | "mediaUrl">;

/** Text a post turns into when it lands in a channel. The server job in lib/server/jobs.ts uses it too. */
export { postMessageText } from "../post-text";
import { postMessageText } from "../post-text";

export async function createPost(wid: string, input: PostInput) {
  const r = newRef(wid, "posts");
  await setDoc(r, { ...input, title: input.title.trim(), publishedAt: null, remindedAt: null, createdBy: me().uid, updatedBy: me().uid, createdAt: now(), updatedAt: now() });
  return r.id;
}
/** A scheduled post goes out in the name of `updatedBy`, so nobody can put words in a teammate's mouth. */
export const updatePost = (wid: string, id: string, patch: Partial<PostInput>) => updateDoc(ref(wid, "posts", id), { ...patch, updatedBy: me().uid, updatedAt: now() });
export const deletePost = (wid: string, id: string) => deleteDoc(ref(wid, "posts", id));

/**
 * Publishes right away: marks it published and drops it into its team channel, if it has one.
 * Does nothing when someone else, or the server job, published it a moment ago.
 */
export async function publishPostNow(wid: string, { id }: Pick<Post, "id">) {
  const uid = me().uid;
  const postRef = ref(wid, "posts", id);
  const done = await runTransaction(db, async (tx) => {
    const post = (await tx.get(postRef)).data() as Post | undefined;
    if (!post) throw new Error("This post was deleted.");
    if (post.status === "published") return null;
    const channel = post.channelId ? ((await tx.get(ref(wid, "channels", post.channelId))).data() as Channel | undefined) : undefined;
    tx.update(postRef, { status: "published", publishedAt: Date.now(), updatedBy: uid, updatedAt: now() });
    const result = { title: post.title, among: channel?.private ? channel.memberIds : undefined };
    if (!post.channelId) return result;
    tx.set(doc(messagesCol(wid, post.channelId)), {
      authorId: uid, text: postMessageText(post), mentions: [], reactions: {}, replyCount: 0, lastReplyAt: null, postId: id, createdAt: now(), editedAt: null,
    });
    tx.update(ref(wid, "channels", post.channelId), { lastMessageAt: now(), lastMessageBy: uid });
    return result;
  });
  if (done) void notifyTeam(wid, { kind: "post", title: `Post published: ${done.title}`, href: `planner?post=${id}` }, done.among);
}
