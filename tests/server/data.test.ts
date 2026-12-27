import { signInWithCredential, GoogleAuthProvider } from "firebase/auth";
import { collection, getDoc, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import type { Firestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as deleteChannelRoute } from "@/app/api/channel/delete/route";
import { POST as emailInvite } from "@/app/api/email/invite/route";
import { POST as emailNotification } from "@/app/api/email/notification/route";
import { POST as deleteWorkspaceRoute } from "@/app/api/workspace/delete/route";
import { createChannel, deleteChannel, deleteMessage, markChannelRead, messagesCol, openDm, repliesCol, sendMessage, sendReply, setChannelMember, toggleReaction, updateChannel } from "@/lib/data/chat";
import { col, ref, wsRef } from "@/lib/data/core";
import { createDocument, deleteDocument, updateDocument } from "@/lib/data/docs";
import { createPost, deletePost, publishPostNow, updatePost } from "@/lib/data/posts";
import { createFolder, createList, createSpace, deleteList, deleteSpace } from "@/lib/data/spaces";
import { addComment, commentsCol, createTask, deleteComment, deleteTask, moveTask, setStatus, toggleAssignee, updateTask } from "@/lib/data/tasks";
import { addTime, startTimer, stopTimer } from "@/lib/data/time";
import { reactToUpdate, saveDailyUpdate } from "@/lib/data/updates";
import { acceptInvite, createWorkspace, deleteWorkspace, ensureProfile, getMyInvite, inviteMember, removeMember, setRole, updateMyMember, updateWorkspace } from "@/lib/data/workspaces";
import { auth } from "@/lib/firebase";
import { fromSnap } from "@/lib/live";
import { adminDb } from "@/lib/server/admin";
import type { Channel, DailyUpdate, Doc, Message, Status, Task, TimeEntry, Workspace } from "@/lib/types";

// The functions the pages call, with the published rules in force. The running emulator loads firestore.rules.
const tag = Date.now().toString(36);
let admin: Firestore;
const made: string[] = [];
const routes: Record<string, (r: Request) => Promise<Response>> = {
  "/api/channel/delete": deleteChannelRoute, "/api/email/invite": emailInvite, "/api/email/notification": emailNotification, "/api/workspace/delete": deleteWorkspaceRoute,
};
const uids: Record<string, string> = {};
/** Signs in as this person; later calls act as them. */
async function be(name: string) {
  const email = `${name}-${tag}@example.com`;
  const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, name, email_verified: true })));
  uids[name] = user.uid;
  await ensureProfile(user);
}
const one = async <T>(wid: string, name: Parameters<typeof ref>[1], id: string) => fromSnap<T>(await getDoc(ref(wid, name, id)));
const all = async <T>(wid: string, name: Parameters<typeof col>[1]) => (await getDocs(col(wid, name))).docs.map((d) => fromSnap<T>(d));
const invite = async (wid: string, name: string, role: "admin" | "member" = "member") => inviteMember(fromSnap<Workspace>(await getDoc(wsRef(wid))), `${name}-${tag}@example.com`, role);
async function team() {
  await be("olga");
  const wid = await createWorkspace("Data test");
  made.push(wid);
  await invite(wid, "mia");
  await be("mia");
  await acceptInvite((await getMyInvite(wid))!);
  return wid;
}
const denied = { code: "permission-denied" };
const open: Status = { id: "todo", name: "To do", color: "#000", kind: "open" };
const done: Status = { id: "done", name: "Done", color: "#000", kind: "done" };

beforeAll(() => {
  admin = adminDb();
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", (url: string | URL | Request, init?: RequestInit) => {
    const route = typeof url === "string" ? routes[url] : undefined;
    return route ? route(new Request(`http://app.test${url}`, init)) : real(url, init);
  });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  for (const wid of made) await admin.recursiveDelete(admin.doc(`workspaces/${wid}`));
});

describe("data functions with the rules in force", () => {
  it("joining adds the person to #general, and being removed ends all access", async () => {
    const wid = await team();
    const general = (await getDocs(query(col(wid, "channels"), where("private", "==", false)))).docs[0];
    expect(general.data().memberIds).toEqual([uids.olga, uids.mia]);
    await updateMyMember(wid, { name: "Mia", title: "Editor" });
    await expect(updateWorkspace(wid, { name: "Mine" })).rejects.toMatchObject(denied);
    await expect(removeMember(wid, uids.olga)).rejects.toMatchObject(denied);
    await be("olga");
    await setRole(wid, uids.mia, "admin");
    await setRole(wid, uids.mia, "member");
    await removeMember(wid, uids.mia);
    expect((await all(wid, "members")).length).toBe(1);
    await be("mia");
    for (const read of [() => getDoc(wsRef(wid)), () => getDocs(col(wid, "tasks")), () => getDocs(messagesCol(wid, general.id)), () => getDocs(col(wid, "members"))]) await expect(read()).rejects.toMatchObject(denied);
    await expect(acceptInvite({ workspaceId: wid, role: "member" })).rejects.toMatchObject(denied);
  });

  it("members can leave by themselves", async () => {
    const wid = await team();
    await removeMember(wid, uids.mia);
    await expect(getDoc(wsRef(wid))).rejects.toMatchObject(denied);
    await be("olga");
    await expect(removeMember(wid, uids.olga)).rejects.toMatchObject(denied);
  });

  it("a member deletes a task and a space that hold other people's work", async () => {
    const wid = await team();
    const { spaceId, listId } = await createSpace(wid, "Mia's space", "#000");
    const id = await createTask(wid, { listId, spaceId, title: "Shared", statusId: "todo", parentId: undefined, assigneeIds: undefined });
    const task = await one<Task>(wid, "tasks", id);
    expect(task).toMatchObject({ parentId: null, assigneeIds: [] });
    const sub = await createTask(wid, { listId, spaceId, title: "Sub", statusId: "todo", parentId: id });
    await be("olga");
    await addComment(wid, task, "From Olga", []);
    await addComment(wid, task, "Delete me", []);
    const mine = (await getDocs(commentsCol(wid, id))).docs.find((d) => d.data().text === "Delete me")!;
    await deleteComment(wid, id, mine.id);
    await expect(deleteComment(wid, id, mine.id)).rejects.toMatchObject(denied);
    expect((await one<Task>(wid, "tasks", id)).commentCount).toBe(1);
    const folderId = await createFolder(wid, spaceId, "Olga's folder");
    const other = await createList(wid, { spaceId, folderId, name: "Olga's list" });
    await be("mia");
    await toggleAssignee(wid, task, uids.olga, "Olga");
    await setStatus(wid, task, done);
    await moveTask(wid, task, { listId: other, spaceId });
    expect((await one<Task>(wid, "tasks", sub)).listId).toBe(other);
    await deleteTask(wid, id);
    expect((await all(wid, "tasks")).length).toBe(0);
    await deleteSpace(wid, spaceId);
    expect((await all<{ spaceId: string }>(wid, "lists")).some((l) => l.spaceId === spaceId)).toBe(false);
  });

  it("members delete only what they made, and lists that hold other people's tasks wait for an admin", async () => {
    const wid = await team();
    const { spaceId, listId } = await createSpace(wid, "Mia's space", "#000");
    const own = await createTask(wid, { listId, spaceId, title: "Mia's", statusId: "todo" });
    const post = await createPost(wid, { title: "Mia's", body: "", platforms: ["team"], status: "draft", scheduledAt: null, channelId: null, ownerId: uids.olga, mediaUrl: "" });
    await addComment(wid, await one<Task>(wid, "tasks", own), "From Mia", []);
    await be("olga");
    const hers = await createTask(wid, { listId, spaceId, title: "Olga's", statusId: "todo" });
    const sub = await createTask(wid, { listId, spaceId, title: "Olga's step", statusId: "todo", parentId: own });
    await addComment(wid, await one<Task>(wid, "tasks", own), "From Olga", []);
    const herPost = await createPost(wid, { title: "Olga's", body: "", platforms: ["team"], status: "draft", scheduledAt: null, channelId: null, ownerId: uids.mia, mediaUrl: "" });
    await be("mia");
    await expect(deleteTask(wid, hers)).rejects.toMatchObject(denied);
    await expect(deletePost(wid, herPost)).rejects.toMatchObject(denied);
    await expect(deleteList(wid, listId)).rejects.toThrow("2 tasks in here were made by other people");
    await expect(deleteSpace(wid, spaceId)).rejects.toThrow("Ask an admin");
    expect((await all(wid, "tasks")).length).toBe(3);
    await deleteTask(wid, own);
    expect((await all<Task>(wid, "tasks")).map((t) => t.id)).toEqual([hers]);
    // Nothing of it stays behind, also not what other people wrote.
    for (const t of [own, sub]) for (const kind of ["comments", "activity"]) expect((await admin.collection(`workspaces/${wid}/tasks/${t}/${kind}`).get()).size).toBe(0);
    await deletePost(wid, post);
    await be("olga");
    await deletePost(wid, herPost);
    await deleteSpace(wid, spaceId);
    expect((await all(wid, "tasks")).length).toBe(0);
  });

  it("a task with many subtasks is deleted completely", async () => {
    const wid = await team();
    const { spaceId, listId } = await createSpace(wid, "Big", "#000");
    const id = await createTask(wid, { listId, spaceId, title: "Big", statusId: "todo" });
    await be("olga");
    const subs = await Promise.all(Array.from({ length: 40 }, (_, i) => createTask(wid, { listId, spaceId, title: `Step ${i}`, statusId: "todo", parentId: id })));
    await be("mia");
    await deleteTask(wid, id);
    expect((await all(wid, "tasks")).length).toBe(0);
    expect((await Promise.all(subs.map((s) => admin.collection(`workspaces/${wid}/tasks/${s}/activity`).get()))).every((x) => x.empty)).toBe(true);
  });

  it("a teammate finishes and reopens a repeating task, and it stays with whoever made it", async () => {
    const wid = await team();
    await be("olga");
    const { spaceId, listId } = await createSpace(wid, "Weekly", "#000");
    const id = await createTask(wid, { listId, spaceId, title: "Report", statusId: "todo", dueDate: "2026-01-05" });
    await createTask(wid, { listId, spaceId, title: "Numbers", statusId: "todo", parentId: id });
    await updateTask(wid, id, { recurrence: { every: 1, unit: "week", weekdays: [], from: "schedule", until: null } });
    await be("mia");
    await setStatus(wid, await one<Task>(wid, "tasks", id), done);
    expect(await one<Task>(wid, "tasks", `${id}-r1`)).toMatchObject({ createdBy: uids.olga, repeatOf: id, title: "Report" });
    await expect(deleteTask(wid, `${id}-r1`)).rejects.toMatchObject(denied);
    await setStatus(wid, await one<Task>(wid, "tasks", id), open);
    expect((await all<Task>(wid, "tasks")).map((t) => t.title).sort()).toEqual(["Numbers", "Report"]);
    expect((await one<Task>(wid, "tasks", id)).recurrence).toMatchObject({ unit: "week" });
    // Again, and one more round after it.
    await setStatus(wid, await one<Task>(wid, "tasks", id), done);
    await setStatus(wid, await one<Task>(wid, "tasks", `${id}-r1`), done);
    expect(await one<Task>(wid, "tasks", `${id}-r2`)).toMatchObject({ createdBy: uids.olga, repeatOf: `${id}-r1` });
  });

  it("chat: counters stay right and a deleted channel takes its messages with it", async () => {
    const wid = await team();
    const cid = await createChannel(wid, { name: "Plans", topic: "", private: true, memberIds: [uids.olga] });
    const channel = await one<Channel>(wid, "channels", cid);
    await sendMessage(wid, channel, "Hello", []);
    const newest = async () => fromSnap<Message>((await getDocs(query(messagesCol(wid, cid), orderBy("createdAt", "desc"), limit(1)))).docs[0]);
    const first = await newest();
    await be("olga");
    await sendReply(wid, channel, first, "One", []);
    await sendReply(wid, channel, first, "Two", []);
    await toggleReaction(wid, cid, first, "👍");
    await markChannelRead(wid, cid);
    const replies = (await getDocs(repliesCol(wid, cid, first.id))).docs;
    await deleteMessage(wid, cid, first.id, replies[0].id);
    await expect(deleteMessage(wid, cid, first.id, replies[0].id)).rejects.toMatchObject(denied);
    expect(await newest()).toMatchObject({ replyCount: 1, reactions: { "👍": [uids.olga] } });
    const dm = await openDm(wid, uids.mia, []);
    expect(await openDm(wid, uids.mia, [])).toBe(dm);
    await expect(deleteChannel(wid, dm)).rejects.toThrow("Only the person who made this channel");

    // Replies of a message that was deleted on its own go too.
    await be("mia");
    await deleteMessage(wid, cid, first.id);
    await sendMessage(wid, channel, "Again", []);
    await updateChannel(wid, cid, { topic: "New" });
    await deleteChannel(wid, cid);
    expect((await admin.collection(`workspaces/${wid}/channels/${cid}/messages`).listDocuments()).length).toBe(0);
    expect((await getDocs(repliesCol(wid, cid, first.id)).catch((e) => e)).code).toBe("permission-denied");
    await expect(deleteChannel(wid, cid)).rejects.toThrow("no longer exists");
  });

  it("a member can't delete someone else's channel, or learn that a private one exists", async () => {
    const wid = await team();
    await be("olga");
    const open = await createChannel(wid, { name: "News", topic: "", private: false, memberIds: [] });
    const secret = await createChannel(wid, { name: "Pay", topic: "", private: true, memberIds: [] });
    await be("mia");
    await setChannelMember(wid, open, uids.mia, true);
    await expect(deleteChannel(wid, open)).rejects.toThrow("Only the person who made this channel");
    await expect(deleteChannel(wid, secret)).rejects.toThrow("no longer exists");
    expect((await admin.doc(`workspaces/${wid}/channels/${secret}`).get()).exists).toBe(true);
  });

  it("two people publishing a post at once put one message in the channel", async () => {
    const wid = await team();
    const general = (await getDocs(query(col(wid, "channels"), where("private", "==", false)))).docs[0].id;
    const id = await createPost(wid, { title: "Launch", body: "", platforms: ["team"], status: "draft", scheduledAt: null, channelId: general, ownerId: uids.olga, mediaUrl: "" });
    await updatePost(wid, id, { body: "Fresh text" });
    await Promise.all([publishPostNow(wid, { id }), publishPostNow(wid, { id })]);
    await publishPostNow(wid, { id });
    const sent = (await getDocs(messagesCol(wid, general))).docs.map((d) => d.data());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ authorId: uids.mia, text: "**Launch**\n\nFresh text", postId: id });
  });

  it("pages, updates and time", async () => {
    const wid = await team();
    const parent = await createDocument(wid, { title: "Parent" });
    await be("olga");
    const child = await createDocument(wid, { title: "Child", parentId: parent });
    await updateDocument(wid, parent, { content: "Olga was here" });
    await saveDailyUpdate(wid, "2026-02-27", { done: "a", today: "", blockers: "", mood: null, taskIds: [] });
    await be("mia");
    await deleteDocument(wid, await one<Doc>(wid, "docs", parent));
    expect(await one<Doc>(wid, "docs", child)).toMatchObject({ parentId: null, updatedBy: uids.olga });
    await reactToUpdate(wid, (await all<DailyUpdate>(wid, "updates"))[0], "👍");
    await startTimer(wid, { taskId: null }, null);
    const running = (await getDocs(query(col(wid, "timeEntries"), where("userId", "==", uids.mia), where("endedAt", "==", null)))).docs[0];
    await stopTimer(wid, fromSnap<TimeEntry>(running));
    await addTime(wid, { taskId: null, note: "", day: "2026-02-27", minutes: 30 });
    expect((await all(wid, "timeEntries")).length).toBe(2);
  });

  it("only the owner deletes the workspace, and nothing is left behind", async () => {
    const wid = await team();
    await expect(deleteWorkspace(wid, "Data test")).rejects.toThrow("Only the owner");
    await be("olga");
    await expect(deleteWorkspace(wid, "Wrong")).rejects.toThrow("does not match");
    await deleteWorkspace(wid, "Data test");
    expect((await admin.doc(`workspaces/${wid}`).listCollections()).length).toBe(0);
    expect((await getDocs(query(collection(wsRef(wid).firestore, "workspaces"), where("memberIds", "array-contains", uids.olga)))).docs.some((d) => d.id === wid)).toBe(false);
  });
});
