import type { Firestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defaultStatuses } from "@/lib/constants";
import { adminAuth, adminDb } from "@/lib/server/admin";
import { runJobs } from "@/lib/server/jobs";

// Shares the emulator with a running app, so it uses its own workspace and clears only that.
const id = `jobs-${Date.now().toString(36)}`;
const [ann, bob] = [`ann-${id}`, `bob-${id}`];
const NOW = Date.parse("2026-01-05T10:00:00Z"); // a Monday
let db: Firestore;
const ws = () => db.doc(`workspaces/${id}`);
const run = (now = NOW) => runJobs(db, now, id);
const post = (key: string, over: object) => ws().collection("posts").doc(key).set({
  title: `Post ${key}`, body: "Hello", platforms: ["team"], status: "scheduled", scheduledAt: NOW - 60_000, publishedAt: null, remindedAt: null, channelId: "news", ownerId: ann, mediaUrl: "", createdBy: ann, ...over,
});
const messages = async (postId: string) => (await ws().collection("channels/news/messages").where("postId", "==", postId).get()).docs;
const notes = async (kind: string) => (await ws().collection("notifications").where("kind", "==", kind).get()).docs.map((d) => d.data());
const outbox = async (prefix: string) => (await db.collection("devOutbox").where("key", ">=", prefix).where("key", "<", `${prefix}~`).get()).docs.map((d) => d.data());

beforeAll(async () => {
  db = adminDb();
  for (const uid of [ann, bob]) await adminAuth().createUser({ uid, email: `${uid}@example.com`, emailVerified: true });
  await ws().set({ name: "Jobs", color: "#000", ownerId: ann, memberIds: [ann, bob], roles: { [ann]: "owner", [bob]: "member" }, timezone: "UTC", digestHour: 9, digestEnabled: false });
  const put = (path: string, data: object) => ws().firestore.doc(`workspaces/${id}/${path}`).set(data);
  await put(`members/${ann}`, { name: "Ann", email: "changed@example.com" });
  await put(`members/${bob}`, { name: "Bob", email: `${bob}@example.com` });
  await put("channels/news", { type: "channel", name: "news", private: false, memberIds: [ann], createdBy: ann, lastMessageAt: null, lastMessageBy: null });
  await put("channels/secret", { type: "channel", name: "secret", private: true, memberIds: [ann], createdBy: ann, lastMessageAt: null, lastMessageBy: null });
  await put("spaces/s1", { name: "S", statuses: defaultStatuses() });
  await put("lists/l1", { name: "Launch", spaceId: "s1" });
});
afterAll(async () => {
  await db.recursiveDelete(ws());
  await adminAuth().deleteUsers([ann, bob]);
});

describe("due posts", () => {
  it("publishes a team post exactly once, even when several runs overlap", async () => {
    await post("p1", {});
    await post("later", { scheduledAt: NOW + 60_000 });
    await post("draft", { status: "draft" });
    const runs = await Promise.all([run(), run(), run()]);
    await run();
    expect(runs.reduce((n, r) => n + r.published, 0)).toBe(1);
    const sent = await messages("p1");
    expect(sent).toHaveLength(1);
    expect(sent[0].data()).toMatchObject({ authorId: ann, text: "**Post p1**\n\nHello" });
    expect((await ws().collection("posts").doc("p1").get()).data()).toMatchObject({ status: "published", publishedAt: NOW });
    expect((await ws().collection("channels").doc("news").get()).data()!.lastMessageBy).toBe(ann);
    expect(await messages("later")).toHaveLength(0);
    expect((await notes("post")).filter((n) => n.title.includes("p1")).map((n) => [n.recipientId, n.title])).toEqual(expect.arrayContaining([[ann, "Published: Post p1"], [bob, "Post published: Post p1"]]));
    expect((await notes("post")).filter((n) => n.title.includes("p1"))).toHaveLength(2);
    expect((await outbox(`post-published/${id}-p1`)).map((m) => m.to)).toEqual([`${ann}@example.com`]);
  });
  it("reminds once per scheduled time about outside platforms and leaves the status alone", async () => {
    await post("p2", { platforms: ["team", "instagram"], ownerId: bob });
    expect((await run()).reminded).toBe(1);
    expect((await run(NOW + 60_000)).reminded).toBe(0);
    expect((await ws().collection("posts").doc("p2").get()).data()).toMatchObject({ status: "scheduled", remindedAt: NOW });
    expect(await messages("p2")).toHaveLength(0);
    await ws().collection("posts").doc("p2").update({ scheduledAt: NOW + 120_000 });
    expect((await run(NOW + 60_000)).reminded).toBe(0);
    expect((await run(NOW + 180_000)).reminded).toBe(1);
    expect(await outbox(`post-reminded/${id}-p2`)).toHaveLength(2);
  });
  it("does not publish into a channel its people can't open, and says so", async () => {
    await post("p3", { channelId: "secret", ownerId: bob, createdBy: bob });
    await post("p4", { channelId: "deleted" });
    // Naming someone from the private channel as the owner is not a way in.
    await post("p5", { channelId: "secret", ownerId: ann, createdBy: bob, updatedBy: bob });
    await post("p6", { createdBy: ann, updatedBy: "someone-who-left" });
    expect(await run()).toMatchObject({ published: 0, reminded: 4, errors: 0 });
    expect((await ws().collection("channels/secret/messages").get()).size).toBe(0);
    expect((await notes("post")).filter((n) => n.title.startsWith("Not published"))).toHaveLength(4);
  });
  it("never writes outside the channels, and keeps a private channel's name from an owner who is not in it", async () => {
    await ws().collection("channels/secret/messages").doc("m1").set({ text: "x" });
    await post("p8", { channelId: "secret/messages/m1" });
    expect(await run()).toMatchObject({ published: 0, reminded: 1, errors: 0 });
    expect((await ws().collection("channels/secret/messages").doc("m1").get()).data()).toEqual({ text: "x" });
    await ws().collection("channels/secret/messages").doc("m1").delete();
    await post("p9", { channelId: "secret", ownerId: bob, createdBy: bob, updatedBy: ann });
    expect((await run()).published).toBe(1);
    const told = JSON.stringify([(await notes("post")).filter((n) => n.title.includes("p9")), await outbox(`post-published/${id}-p9`)]);
    expect(told).toContain("private channel");
    expect(told).not.toMatch(/secret/);
  });
  it("publishes in the name of whoever changed the post last, not the owner they picked", async () => {
    await post("p7", { ownerId: ann, createdBy: ann, updatedBy: bob, body: "I quit" });
    expect((await run()).published).toBe(1);
    expect((await messages("p7"))[0].data().authorId).toBe(bob);
    expect((await ws().collection("channels").doc("news").get()).data()!.lastMessageBy).toBe(bob);
  });
});

describe("daily digest", () => {
  it("goes out once per person and day, with due notices in the inbox", async () => {
    await ws().update({ digestEnabled: true });
    const task = (key: string, over: object) => ws().collection("tasks").doc(key).set({ title: `Task ${key}`, listId: "l1", spaceId: "s1", statusId: "todo", assigneeIds: [ann], dueDate: "2026-01-05", completedAt: null, ...over });
    await Promise.all([
      task("a", {}), task("b", { dueDate: "2026-01-02" }), task("c", { statusId: "done", completedAt: 1 }),
      ws().collection("updates").doc(`2026-01-04_${bob}`).set({ day: "2026-01-04", authorId: bob, blockers: "Waiting for photos" }),
      db.doc(`users/${bob}`).set({ prefs: { emailDigest: false } }),
    ]);
    expect((await run(Date.parse("2026-01-05T08:59:00Z"))).digests).toBe(0);
    const runs = await Promise.all([run(), run()]);
    await run(NOW + 3_600_000);
    expect(runs.reduce((n, r) => n + r.digests, 0)).toBe(1);
    expect(runs.reduce((n, r) => n + r.dueNotices, 0)).toBe(1);
    const mails = await outbox(`digest/${id}`);
    expect(mails.map((m) => m.to)).toEqual([`${ann}@example.com`]);
    for (const s of ["Task a", "Task b", "Bob: Waiting for photos"]) expect(mails[0].text).toContain(s);
    expect(mails[0].text).not.toContain("Task c");
    expect(await notes("due")).toEqual([expect.objectContaining({ recipientId: ann, href: "l/l1?task=a" })]);
    expect((await ws().get()).data()!.lastDigestDay).toBe("2026-01-05");
  });
});
