import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { arrayRemove, arrayUnion, deleteDoc, deleteField, doc, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

// What a hostile account could try. Complete, realistic documents, so each refusal is about the one thing that is wrong.
let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-gm-attacks",
    firestore: { host: "127.0.0.1", port: 8080, rules: readFileSync(process.env.RULES_FILE ?? "firestore.rules", "utf8") },
  });
});
afterAll(() => env.cleanup());

const mail = (uid: string) => `${uid}@example.com`;
const as = (uid: string) => env.authenticatedContext(uid, { email: mail(uid), email_verified: true }).firestore() as unknown as Firestore;
const W = "workspaces/w1";
const now = serverTimestamp;
const people = ["owner", "admin", "ann", "bob"];
const workspace = (over: object = {}) => ({ name: "W", color: "#000", ownerId: "owner", memberIds: people, roles: { owner: "owner", admin: "admin", ann: "member", bob: "member" }, timezone: "UTC", digestHour: 9, digestEnabled: true, createdAt: now(), ...over });
const member = (uid: string, over: object = {}) => ({ name: uid, email: mail(uid), photoURL: null, title: "", joinedAt: now(), ...over });
const invite = (uid: string, by: string, over: object = {}) => ({ email: mail(uid), role: "member", workspaceId: "w1", workspaceName: "W", invitedBy: by, invitedByName: by, createdAt: now(), ...over });
const space = (by: string, over: object = {}) => ({ name: "S", color: "#000", statuses: [{ id: "todo", name: "To do", color: "#000", kind: "open" }], order: 1, createdBy: by, createdAt: now(), ...over });
const list = (by: string, over: object = {}) => ({ spaceId: "s1", folderId: null, name: "L", description: "", order: 1, createdBy: by, ...over });
const task = (by: string, over: object = {}) => ({
  listId: "l1", spaceId: "s1", parentId: null, title: "T", description: "", statusId: "todo", priority: null, assigneeIds: [], tags: [], startDate: null, dueDate: null,
  estimateMinutes: null, checklist: [], links: [], blockedBy: [], order: 1, commentCount: 0, createdBy: by, createdAt: now(), updatedAt: now(), completedAt: null, ...over,
});
const comment = (by: string, over: object = {}) => ({ authorId: by, text: "hi", mentions: [], createdAt: now(), editedAt: null, ...over });
const channel = (by: string, over: object = {}) => ({ type: "channel", name: "c", topic: "", private: false, memberIds: [by], createdBy: by, createdAt: now(), lastMessageAt: null, lastMessageBy: null, ...over });
const message = (by: string, over: object = {}) => ({ authorId: by, text: "hi", mentions: [], reactions: {}, replyCount: 0, lastReplyAt: null, postId: null, createdAt: now(), editedAt: null, ...over });
const update = (by: string, day: string, over: object = {}) => ({ day, authorId: by, done: "a", today: "", blockers: "", mood: null, taskIds: [], reactions: {}, createdAt: now(), updatedAt: now(), ...over });
const post = (by: string, over: object = {}) => ({ title: "P", body: "", platforms: ["team"], status: "scheduled", scheduledAt: 5, publishedAt: null, remindedAt: null, channelId: "open", ownerId: by, mediaUrl: "", createdBy: by, updatedBy: by, createdAt: now(), updatedAt: now(), ...over });
const page = (by: string, over: object = {}) => ({ title: "D", content: "", parentId: null, spaceId: null, order: 1, createdBy: by, updatedBy: by, createdAt: now(), updatedAt: now(), ...over });
const time = (by: string, over: object = {}) => ({ userId: by, taskId: null, note: "", day: "2026-01-05", startedAt: 1, endedAt: 2, minutes: 5, ...over });
const note = (over: object = {}) => ({ recipientId: "bob", actorId: "ann", kind: "mention", title: "t", body: "", href: "inbox", read: false, createdAt: now(), ...over });

const seed = (entries: Record<string, object>) => env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore() as unknown as Firestore;
  for (const [path, data] of Object.entries(entries)) await setDoc(doc(db, path), data);
});
beforeEach(async () => {
  await env.clearFirestore();
  await seed({
    [W]: workspace(), ...Object.fromEntries(people.map((u) => [`${W}/members/${u}`, member(u)])),
    [`${W}/spaces/s1`]: space("ann"), [`${W}/lists/l1`]: list("bob"), [`${W}/tasks/t1`]: task("ann"), [`${W}/tasks/t1/comments/c1`]: comment("ann"),
    [`${W}/channels/open`]: channel("ann", { memberIds: ["ann", "bob", "admin"] }), [`${W}/channels/open/messages/m1`]: message("ann"), [`${W}/channels/open/messages/m1/replies/r1`]: message("ann"),
    [`${W}/channels/secret`]: channel("ann", { private: true, memberIds: ["ann", "bob", "owner"] }), [`${W}/channels/secret/messages/m1`]: message("ann"),
    [`${W}/updates/2026-01-05_ann`]: update("ann", "2026-01-05"), [`${W}/posts/p1`]: post("ann"), [`${W}/docs/d1`]: page("ann"), [`${W}/timeEntries/e1`]: time("ann"),
  });
});
const at = (uid: string, path: string) => doc(as(uid), `${W}/${path}`);
const join = (uid: string, over: object = {}) => {
  const db = as(uid);
  const b = writeBatch(db);
  b.update(doc(db, W), { memberIds: arrayUnion(uid), [`roles.${uid}`]: "member", ...over });
  b.set(doc(db, `${W}/members/${uid}`), member(uid));
  b.delete(doc(db, `${W}/invites/${mail(uid)}`));
  return b.commit();
};
const remove = (by: string, uid: string) => {
  const db = as(by);
  const b = writeBatch(db);
  b.delete(doc(db, `${W}/members/${uid}`));
  b.update(doc(db, W), { memberIds: arrayRemove(uid), [`roles.${uid}`]: deleteField() });
  return b.commit();
};

describe("strangers", () => {
  it("can't break someone's start page with an invitation that is not text", async () => {
    const db = as("eve");
    await assertSucceeds(setDoc(doc(db, "workspaces/evil"), workspace({ ownerId: "eve", memberIds: ["eve"], roles: { eve: "owner" } })));
    const send = (over: object) => setDoc(doc(db, `workspaces/evil/invites/${mail("ann")}`), invite("ann", "eve", { workspaceId: "evil", ...over }));
    await assertFails(send({ workspaceName: { a: 1 } }));
    await assertFails(send({ invitedByName: ["x"] }));
    await assertFails(send({ workspaceName: "x".repeat(200) }));
    await assertFails(send({ extra: 1 }));
    await assertSucceeds(send({}));
  });
  it("can't start a workspace with settings the scheduled jobs can't read", async () => {
    const make = (over: object) => setDoc(doc(as("eve"), "workspaces/evil"), workspace({ ownerId: "eve", memberIds: ["eve"], roles: { eve: "owner" }, ...over }));
    for (const over of [{ timezone: 5 }, { digestHour: "9" }, { digestHour: 24 }, { digestEnabled: "yes" }, { color: 1 }, { lastDigestDay: "2026-01-01" }]) await assertFails(make(over));
    await assertSucceeds(make({}));
  });
});

describe("people who were removed", () => {
  it("an admin can't keep a way back in by inviting their own address first", async () => {
    await assertSucceeds(setDoc(at("admin", `invites/${mail("admin")}`), invite("admin", "admin", { role: "admin" })));
    await assertSucceeds(remove("owner", "admin"));
    await assertFails(join("admin", { "roles.admin": "admin" }));
  });
  it("invitations stop working once the person who sent them is no longer an admin", async () => {
    await assertSucceeds(setDoc(at("admin", `invites/${mail("eve")}`), invite("eve", "admin")));
    await assertSucceeds(updateDoc(doc(as("owner"), W), { "roles.admin": "member" }));
    await assertFails(join("eve"));
    await assertSucceeds(updateDoc(doc(as("owner"), W), { "roles.admin": "admin" }));
    await assertSucceeds(join("eve"));
  });
  it("can't write anything any more", async () => {
    await assertSucceeds(remove("admin", "bob"));
    await assertFails(setDoc(at("bob", "tasks/x"), task("bob")));
    await assertFails(updateDoc(at("bob", "channels/secret"), { topic: "x" }));
    await assertFails(setDoc(at("bob", "channels/secret/messages/x"), message("bob")));
    await assertFails(setDoc(at("bob", "timeEntries/x"), time("bob")));
    await assertFails(setDoc(at("bob", "members/bob"), member("bob")));
  });
});

describe("admins", () => {
  it("change only the settings, and only to usable values", async () => {
    const edit = (over: object) => updateDoc(doc(as("admin"), W), over);
    for (const over of [{ lastDigestDay: "2030-01-01" }, { createdAt: 0 }, { digestHour: "nine" }, { timezone: null }, { memberIds: [...people, "ann"] }]) await assertFails(edit(over));
    await assertSucceeds(edit({ name: "N", color: "#111", timezone: "Asia/Kolkata", digestHour: 18, digestEnabled: false }));
  });
});

describe("one member can't break the workspace for everyone", () => {
  it("with profiles", async () => {
    for (const over of [{ name: 5 }, { name: "" }, { title: {} }, { photoURL: "javascript:alert(1)" }]) await assertFails(updateDoc(at("ann", "members/ann"), over));
    await assertSucceeds(updateDoc(at("ann", "members/ann"), { name: "Ann", title: "Lead", photoURL: "https://example.com/a.png" }));
  });
  it("with tasks, lists and spaces", async () => {
    for (const over of [{ assigneeIds: null }, { title: "x".repeat(2000) }, { dueDate: "soon" }, { dueDate: "2026-02-30" }, { links: "x" }, { checklist: {} }, { completedAt: "now" }, { order: "1" }, { listId: null }]) {
      await assertFails(updateDoc(at("bob", "tasks/t1"), over));
      await assertFails(setDoc(at("bob", "tasks/x"), task("bob", over)));
    }
    await assertSucceeds(setDoc(at("bob", "tasks/x"), task("bob", { dueDate: "2026-02-28", completedAt: 5, assigneeIds: ["ann"] })));
    await assertFails(updateDoc(at("bob", "spaces/s1"), { statuses: null }));
    await assertFails(updateDoc(at("bob", "spaces/s1"), { statuses: [] }));
    await assertFails(updateDoc(at("bob", "lists/l1"), { name: 1 }));
    await assertSucceeds(updateDoc(at("bob", "spaces/s1"), { name: "Renamed" }));
  });
  it("with updates, posts, pages and time", async () => {
    await assertFails(setDoc(at("bob", "updates/zzz_bob"), update("bob", "zzz")));
    await assertFails(setDoc(at("bob", "updates/2026-13-01_bob"), update("bob", "2026-13-01")));
    await assertFails(setDoc(at("bob", "updates/2026-01-05_bob"), update("bob", "2026-01-05", { blockers: { a: 1 } })));
    await assertSucceeds(setDoc(at("bob", "updates/2026-01-05_bob"), update("bob", "2026-01-05")));
    for (const over of [{ platforms: null }, { platforms: ["myspace"] }, { scheduledAt: "x" }, { status: "live" }, { title: 3 }, { mediaUrl: "javascript:alert(1)" }]) await assertFails(setDoc(at("bob", "posts/x"), post("bob", over)));
    await assertSucceeds(setDoc(at("bob", "posts/x"), post("bob", { mediaUrl: "https://example.com/a.png" })));
    await assertFails(updateDoc(at("bob", "docs/d1"), { content: 5, updatedBy: "bob" }));
    for (const over of [{ minutes: "5" }, { minutes: -5 }, { day: "x" }]) await assertFails(setDoc(at("bob", "timeEntries/x"), time("bob", over)));
    await assertSucceeds(setDoc(at("bob", "timeEntries/x"), time("bob")));
  });
  it("with notifications", async () => {
    for (const over of [{ title: {} }, { title: "x".repeat(300) }, { body: "x".repeat(900) }, { href: 5 }, { href: "https://evil.example" }, { href: "/evil.example" }, { kind: "due" }, { kind: "nope" }]) {
      await assertFails(setDoc(at("ann", "notifications/x"), note(over)));
    }
    for (const [i, href] of ["inbox", "l/abc?task=x-y", "chat/dm_a_b?thread=q", "planner?post=1", "updates?day=2026-01-05"].entries()) await assertSucceeds(setDoc(at("ann", `notifications/ok${i}`), note({ href })));
  });
});

describe("chat", () => {
  it("only the channel's creator or an admin takes other people out", async () => {
    await assertFails(updateDoc(at("bob", "channels/open"), { memberIds: arrayRemove("ann") }));
    await assertFails(updateDoc(at("bob", "channels/secret"), { memberIds: ["bob"] }));
    await assertFails(updateDoc(at("bob", "channels/open"), { memberIds: "bob" }));
    await assertSucceeds(updateDoc(at("bob", "channels/open"), { memberIds: arrayRemove("bob") }));
    await assertSucceeds(updateDoc(at("admin", "channels/open"), { memberIds: arrayRemove("ann") }));
    await assertSucceeds(updateDoc(at("bob", "channels/secret"), { memberIds: arrayUnion("admin") }));
    await assertFails(updateDoc(at("bob", "channels/secret"), { memberIds: arrayUnion("eve") }));
  });
  it("can't fake who wrote last or when", async () => {
    await assertFails(updateDoc(at("bob", "channels/open"), { lastMessageAt: 9e12, lastMessageBy: "bob" }));
    await assertFails(updateDoc(at("bob", "channels/open"), { lastMessageAt: now(), lastMessageBy: "ann" }));
    await assertSucceeds(updateDoc(at("bob", "channels/open"), { lastMessageAt: now(), lastMessageBy: "bob" }));
  });
  it("messages carry the real time, start without reactions and stay text", async () => {
    for (const path of ["channels/open/messages/x", "channels/open/messages/m1/replies/x"]) {
      for (const over of [{ createdAt: 1 }, { reactions: { ok: ["ann"] } }, { text: ["a"] }, { text: "" }]) await assertFails(setDoc(at("bob", path), message("bob", over)));
      await assertSucceeds(setDoc(at("bob", path), message("bob")));
      await assertFails(updateDoc(at("bob", path), { text: "x".repeat(10_001) }));
      await assertFails(updateDoc(at("bob", path), { createdAt: now() }));
      await assertSucceeds(updateDoc(at("bob", path), { text: "edited", editedAt: 5 }));
    }
  });
  it("a channel is deleted by the server, so its messages can't be read by reusing its id", async () => {
    await assertFails(deleteDoc(at("ann", "channels/secret")));
  });
});

describe("speaking for others", () => {
  it("comments stay inside their limits when edited", async () => {
    await assertFails(updateDoc(at("ann", "tasks/t1/comments/c1"), { text: "x".repeat(10_001) }));
    await assertFails(updateDoc(at("ann", "tasks/t1/comments/c1"), { text: 5 }));
    await assertFails(setDoc(at("ann", "tasks/t1/comments/x"), comment("ann", { text: ["a"] })));
    await assertSucceeds(updateDoc(at("ann", "tasks/t1/comments/c1"), { text: "ok", editedAt: 1 }));
  });
  it("a post records who changed it last, because it is published in that person's name", async () => {
    await assertFails(updateDoc(at("bob", "posts/p1"), { body: "I quit" }));
    await assertFails(updateDoc(at("bob", "posts/p1"), { body: "I quit", updatedBy: "ann" }));
    await assertSucceeds(updateDoc(at("bob", "posts/p1"), { body: "I quit", updatedBy: "bob" }));
    await assertFails(setDoc(at("bob", "posts/x"), post("bob", { updatedBy: "ann" })));
  });
  it("a page can't name someone else as its last editor", async () => {
    await assertFails(updateDoc(at("bob", "docs/d1"), { content: "x", updatedBy: "admin" }));
    await assertFails(updateDoc(at("bob", "docs/d1"), { content: "x" }));
    await assertSucceeds(updateDoc(at("bob", "docs/d1"), { content: "x", updatedBy: "bob" }));
    await assertSucceeds(updateDoc(at("admin", "docs/d1"), { parentId: null }));
  });
});

describe("clean-up the app does", () => {
  it("whoever made a space can delete it with other people's lists inside", async () => {
    const db = as("ann");
    const b = writeBatch(db);
    for (const p of ["tasks/t1", "lists/l1", "spaces/s1"]) b.delete(doc(db, `${W}/${p}`));
    await assertSucceeds(b.commit());
  });
  it("but nobody can pull a list into their own space to delete it", async () => {
    await assertSucceeds(setDoc(at("ann", "spaces/mine"), space("ann")));
    await seed({ [`${W}/spaces/s2`]: space("bob"), [`${W}/lists/l2`]: list("bob", { spaceId: "s2" }) });
    await assertFails(deleteDoc(at("ann", "lists/l2")));
    await assertFails(updateDoc(at("ann", "lists/l2"), { spaceId: "mine" }));
  });
});
