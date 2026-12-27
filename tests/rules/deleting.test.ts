import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, serverTimestamp as now, setDoc, updateDoc, writeBatch, type Firestore } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

// Who may delete tasks and posts, and the ways around that a teammate could try.
let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-gm-deleting",
    firestore: { host: "127.0.0.1", port: 8080, rules: readFileSync(process.env.RULES_FILE ?? "firestore.rules", "utf8") },
  });
});
afterAll(() => env.cleanup());

const W = "workspaces/w1";
const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore() as unknown as Firestore;
const at = (uid: string, path: string) => doc(as(uid), `${W}/${path}`);
const daily = { every: 1, unit: "day", weekdays: [], from: "schedule", until: null };
const task = (by: string, over: object = {}) => ({
  listId: "l1", spaceId: "s1", parentId: null, title: "T", description: "", statusId: "todo", priority: null, assigneeIds: [], tags: [], startDate: null, dueDate: null,
  estimateMinutes: null, checklist: [], links: [], blockedBy: [], order: 1, commentCount: 0, createdBy: by, createdAt: now(), updatedAt: now(), completedAt: null, ...over,
});
const post = (by: string, over: object = {}) => ({
  title: "P", body: "", platforms: ["team"], status: "draft", scheduledAt: null, publishedAt: null, remindedAt: null, channelId: "open", ownerId: by, mediaUrl: "",
  createdBy: by, updatedBy: by, createdAt: now(), updatedAt: now(), ...over,
});
const seed = (entries: Record<string, object>) => env.withSecurityRulesDisabled(async (ctx) => {
  const b = writeBatch(ctx.firestore() as unknown as Firestore);
  for (const [path, data] of Object.entries(entries)) b.set(doc(ctx.firestore() as unknown as Firestore, path), data);
  await b.commit();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seed({
    [W]: { name: "W", ownerId: "owner", memberIds: ["owner", "admin", "ann", "bob"], roles: { owner: "owner", admin: "admin", ann: "member", bob: "member" } },
    [`${W}/tasks/t1`]: task("ann"), [`${W}/tasks/sub`]: task("bob", { parentId: "t1" }), [`${W}/tasks/mine`]: task("bob"),
    [`${W}/tasks/t1/comments/c1`]: { authorId: "bob", text: "x", mentions: [], createdAt: now(), editedAt: null },
    [`${W}/tasks/t1/activity/a1`]: { actorId: "ann", text: "created this task", createdAt: now() },
    [`${W}/posts/p1`]: post("ann", { ownerId: "bob" }),
  });
});

describe("tasks", () => {
  it("are deleted by whoever made them or an admin, not by other members or outsiders", async () => {
    for (const who of ["bob", "eve"]) await assertFails(deleteDoc(at(who, "tasks/t1")));
    await assertSucceeds(deleteDoc(at("ann", "tasks/t1")));
    await assertSucceeds(deleteDoc(at("admin", "tasks/mine")));
    await assertSucceeds(deleteDoc(at("bob", "tasks/mine"))); // already gone
    await assertFails(deleteDoc(at("eve", "tasks/mine")));
  });
  it("take the subtasks, comments and history of other people with them", async () => {
    const db = as("ann");
    const b = writeBatch(db);
    for (const p of ["tasks/sub", "tasks/t1", "tasks/t1/comments/c1", "tasks/t1/activity/a1"]) b.delete(doc(db, `${W}/${p}`));
    await assertSucceeds(b.commit());
  });
  it("a subtask can be removed by whoever made it or its task", async () => {
    await assertSucceeds(deleteDoc(at("ann", "tasks/sub")));
    await seed({ [`${W}/tasks/sub2`]: task("ann", { parentId: "t1" }) });
    await assertFails(deleteDoc(at("bob", "tasks/sub2")));
  });
  it("can't be claimed first: not by its maker, its parent or its round", async () => {
    for (const over of [{ createdBy: "bob" }, { parentId: "mine" }, { repeatOf: "mine" }, { createdAt: now() }, { updatedAt: 5 }]) await assertFails(updateDoc(at("bob", "tasks/t1"), over));
    const db = as("bob");
    const b = writeBatch(db);
    b.update(doc(db, `${W}/tasks/t1`), { parentId: "mine" });
    b.delete(doc(db, `${W}/tasks/mine`));
    await assertFails(b.commit());
    await assertSucceeds(updateDoc(at("bob", "tasks/t1"), { title: "Better", listId: "l2", updatedAt: now() }));
    await assertFails(deleteDoc(at("bob", "tasks/t1")));
  });
  it("keep their history and other people's comments while they exist", async () => {
    for (const who of ["bob", "ann", "admin"]) await assertFails(deleteDoc(at(who, "tasks/t1/activity/a1")));
    await assertFails(deleteDoc(at("ann", "tasks/t1/comments/c1")));
    await assertSucceeds(deleteDoc(at("bob", "tasks/t1/comments/c1")));
  });
});

describe("repeating tasks", () => {
  const finish = (uid: string, over: object = {}, done: object = { completedAt: 5, recurrence: null }, id = "r-r1") => {
    const db = as(uid);
    const b = writeBatch(db);
    b.update(doc(db, `${W}/tasks/r`), { statusId: "done", updatedAt: now(), ...done });
    b.set(doc(db, `${W}/tasks/${id}`), task("ann", { recurrence: daily, repeatOf: "r", ...over }));
    return b.commit();
  };
  const reopen = (uid: string) => {
    const db = as(uid);
    const b = writeBatch(db);
    b.update(doc(db, `${W}/tasks/r`), { statusId: "todo", completedAt: null, recurrence: daily, updatedAt: now() });
    b.delete(doc(db, `${W}/tasks/r-r1`));
    return b.commit();
  };
  beforeEach(() => seed({ [`${W}/tasks/r`]: task("ann", { recurrence: daily }) }));

  it("the next round stays with whoever made the first, also when a teammate finishes it", async () => {
    await assertSucceeds(finish("bob"));
    await assertFails(deleteDoc(at("bob", "tasks/r-r1")));
    await assertSucceeds(deleteDoc(at("ann", "tasks/r-r1")));
  });
  it("that is no way to make tasks in a teammate's name", async () => {
    await assertFails(setDoc(at("bob", "tasks/x"), task("ann")));
    await assertFails(setDoc(at("bob", "tasks/r-r1"), task("ann", { repeatOf: "r" })));
    await assertFails(finish("bob", {}, { title: "Still open" }));
    await assertFails(finish("bob", {}, {}, "x"));
    await assertFails(finish("bob", {}, undefined, "x"));
    await assertFails(finish("bob", { createdBy: "owner" }));
    await assertFails(finish("bob", { repeatOf: "t1" }));
  });
  it("reopening takes the next round back, but only while nobody has touched it", async () => {
    await assertSucceeds(finish("bob"));
    await assertSucceeds(reopen("bob"));
    await assertSucceeds(finish("bob"));
    await assertSucceeds(updateDoc(at("ann", "tasks/r-r1"), { title: "Changed", updatedAt: now() }));
    await assertFails(reopen("bob"));
    await assertSucceeds(reopen("ann"));
  });
});

describe("posts", () => {
  it("are deleted by whoever made them or an admin, not by the owner someone picked", async () => {
    await assertFails(deleteDoc(at("bob", "posts/p1")));
    await assertFails(updateDoc(at("bob", "posts/p1"), { createdBy: "bob", updatedBy: "bob" }));
    await assertSucceeds(updateDoc(at("bob", "posts/p1"), { body: "New", updatedBy: "bob" }));
    await assertSucceeds(deleteDoc(at("ann", "posts/p1")));
    await seed({ [`${W}/posts/p2`]: post("ann") });
    await assertSucceeds(deleteDoc(at("admin", "posts/p2")));
  });
  it("go to a channel, not to some other place in the database", async () => {
    for (const channelId of ["open/messages/m1", "", ".."]) await assertFails(setDoc(at("bob", "posts/x"), post("bob", { channelId })));
    await assertSucceeds(setDoc(at("bob", "posts/x"), post("bob", { channelId: "dm_a-b_c" })));
  });
});
