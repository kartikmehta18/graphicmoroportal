import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import {
  arrayUnion, collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

// A separate project id, so clearing it never touches the data of the running app.
let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-gm-rules",
    firestore: { host: "127.0.0.1", port: 8080, rules: readFileSync(process.env.RULES_FILE ?? "firestore.rules", "utf8") },
  });
});
afterAll(() => env.cleanup());

const mail = (uid: string) => `${uid}@example.com`;
const as = (uid: string, verified = true) => env.authenticatedContext(uid, { email: mail(uid), email_verified: verified }).firestore() as unknown as Firestore;
const nobody = () => env.unauthenticatedContext().firestore() as unknown as Firestore;
const W = "workspaces/w1";
const member = (uid: string) => ({ name: uid, email: mail(uid), photoURL: null, title: "", joinedAt: 1 });
const channel = (over: object) => ({ type: "channel", name: "c", topic: "", private: false, memberIds: ["owner"], createdBy: "owner", createdAt: 1, lastMessageAt: null, lastMessageBy: null, ...over });
const message = (authorId: string, over: object = {}) => ({ authorId, text: "hi", mentions: [], reactions: {}, replyCount: 0, lastReplyAt: null, postId: null, createdAt: serverTimestamp(), editedAt: null, ...over });
const invite = (uid: string, role = "member", over: object = {}) => ({ email: mail(uid), role, workspaceId: "w1", workspaceName: "W", invitedBy: "owner", invitedByName: "owner", createdAt: 1, ...over });
const task = (createdBy: string) => ({ title: "T", description: "", listId: "l1", spaceId: "s1", statusId: "todo", order: 1, assigneeIds: [], tags: [], checklist: [], links: [], blockedBy: [], createdBy });
const update = (authorId: string, day: string) => ({ day, authorId, done: "a", today: "", blockers: "", mood: null, taskIds: [], reactions: {} });
const time = (userId: string) => ({ userId, taskId: null, note: "", day: "2026-01-05", startedAt: 1, endedAt: 2, minutes: 5 });
const note = (over: object) => ({ recipientId: "bob", actorId: "ann", kind: "mention", title: "t", body: "", href: "inbox", read: false, createdAt: 1, ...over });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    const put = (path: string, data: object) => setDoc(doc(db, path), data);
    await put(W, { name: "W", color: "#000", ownerId: "owner", memberIds: ["owner", "admin", "ann", "bob"], roles: { owner: "owner", admin: "admin", ann: "member", bob: "member" }, timezone: "UTC", digestHour: 9, digestEnabled: true, createdAt: 1 });
    await Promise.all([
      ...["owner", "admin", "ann", "bob"].map((u) => put(`${W}/members/${u}`, member(u))),
      put("users/bob", { name: "bob", email: mail("bob") }),
      put(`${W}/invites/${mail("newbie")}`, invite("newbie")),
      put(`${W}/tasks/t1`, task("ann")),
      put(`${W}/tasks/t1/comments/c1`, { authorId: "ann", text: "x", mentions: [], createdAt: serverTimestamp(), editedAt: null }),
      put(`${W}/spaces/s1`, { name: "S", createdBy: "ann" }),
      put(`${W}/channels/open`, channel({})), put(`${W}/channels/open/messages/m1`, message("ann")), put(`${W}/channels/open/messages/m1/replies/r1`, message("ann")),
      put(`${W}/channels/secret`, channel({ private: true, memberIds: ["owner", "ann"] })), put(`${W}/channels/secret/messages/m1`, message("ann")), put(`${W}/channels/secret/messages/m1/replies/r1`, message("ann")),
      put(`${W}/channels/dm_ann_bob`, channel({ type: "dm", private: true, memberIds: ["ann", "bob"], createdBy: "ann" })), put(`${W}/channels/dm_ann_bob/messages/m1`, message("ann")),
      put(`${W}/notifications/n1`, note({})),
      put(`${W}/updates/2026-01-05_ann`, update("ann", "2026-01-05")),
      put(`${W}/timeEntries/e1`, time("ann")),
      put(`${W}/jobRuns/digest_2026-01-05`, { finished: true }),
    ]);
  });
});

const joinBatch = (db: Firestore, uid: string, role: string, keepInvite = false) => {
  const b = writeBatch(db);
  b.update(doc(db, W), { memberIds: arrayUnion(uid), [`roles.${uid}`]: role });
  b.set(doc(db, `${W}/members/${uid}`), member(uid));
  if (!keepInvite) b.delete(doc(db, `${W}/invites/${mail(uid)}`));
  return b.commit();
};
const removeBatch = (db: Firestore, uid: string) => {
  const b = writeBatch(db);
  b.delete(doc(db, `${W}/members/${uid}`));
  b.update(doc(db, W), { memberIds: ["owner", "admin", "ann", "bob"].filter((x) => x !== uid), [`roles.${uid}`]: deleteField() });
  return b.commit();
};

describe("outsiders", () => {
  it("read nothing in a workspace", async () => {
    for (const db of [nobody(), as("stranger")]) {
      for (const p of [W, `${W}/tasks/t1`, `${W}/channels/open`, `${W}/channels/open/messages/m1`, `${W}/members/ann`, `${W}/updates/2026-01-05_ann`, "users/bob"]) await assertFails(getDoc(doc(db, p)));
      await assertFails(getDocs(collection(db, `${W}/tasks`)));
      await assertFails(getDocs(collection(db, "workspaces")));
    }
  });
  it("write nothing in a workspace", async () => {
    const db = as("stranger");
    await assertFails(setDoc(doc(db, `${W}/tasks/x`), task("stranger")));
    await assertFails(setDoc(doc(db, `${W}/members/stranger`), member("stranger")));
    await assertFails(updateDoc(doc(db, W), { name: "mine" }));
  });
  it("can start their own workspace, but only as its owner and only member", async () => {
    const db = as("stranger");
    const ws = { name: "N", color: "#000", ownerId: "stranger", memberIds: ["stranger"], roles: { stranger: "owner" }, timezone: "UTC", digestHour: 9, digestEnabled: true };
    await assertSucceeds(setDoc(doc(db, "workspaces/n1"), ws));
    await assertFails(setDoc(doc(db, "workspaces/n2"), { ...ws, memberIds: ["stranger", "bob"], roles: { stranger: "owner", bob: "member" } }));
    await assertFails(setDoc(doc(db, "workspaces/n3"), { ...ws, ownerId: "bob" }));
  });
  it("nobody reaches server-only collections", async () => {
    for (const db of [as("owner"), nobody()]) {
      for (const p of ["devOutbox/x", "rateLimits/x", `${W}/jobRuns/digest_2026-01-05`]) {
        await assertFails(getDoc(doc(db, p)));
        await assertFails(setDoc(doc(db, p), { a: 1 }));
      }
    }
  });
});

describe("joining", () => {
  it("works with an invitation and its role, and uses the invitation up", async () => {
    await assertSucceeds(getDocs(query(collectionGroup(as("newbie"), "invites"), where("email", "==", mail("newbie")))));
    await assertFails(joinBatch(as("newbie"), "newbie", "admin"));
    await assertFails(joinBatch(as("newbie"), "newbie", "member", true));
    await assertSucceeds(joinBatch(as("newbie"), "newbie", "member"));
    await assertSucceeds(getDoc(doc(as("newbie"), `${W}/tasks/t1`)));
  });
  it("is refused without an invitation or with an unverified address", async () => {
    await assertFails(joinBatch(as("stranger"), "stranger", "member"));
    await assertFails(joinBatch(as("newbie", false), "newbie", "member"));
    await assertFails(getDoc(doc(as("newbie", false), `${W}/invites/${mail("newbie")}`)));
    await assertFails(getDoc(doc(as("stranger"), `${W}/invites/${mail("newbie")}`)));
  });
  it("lets the invited person decline", () => assertSucceeds(deleteDoc(doc(as("newbie"), `${W}/invites/${mail("newbie")}`))));
  it("only admins invite, and never as owner", async () => {
    const id = `${W}/invites/${mail("x")}`;
    await assertFails(setDoc(doc(as("ann"), id), invite("x", "member", { invitedBy: "ann" })));
    await assertSucceeds(setDoc(doc(as("admin"), id), invite("x", "member", { invitedBy: "admin" })));
    await assertFails(setDoc(doc(as("admin"), id), invite("x", "owner", { invitedBy: "admin" })));
    await assertFails(setDoc(doc(as("admin"), id), invite("x", "member", { invitedBy: "owner" })));
  });
});

describe("roles", () => {
  it("members can't promote themselves or change settings", async () => {
    await assertFails(updateDoc(doc(as("ann"), W), { "roles.ann": "admin" }));
    await assertFails(updateDoc(doc(as("ann"), W), { name: "New" }));
    await assertFails(removeBatch(as("ann"), "bob"));
  });
  it("admins change settings, roles and remove people", async () => {
    await assertSucceeds(updateDoc(doc(as("admin"), W), { name: "New", digestHour: 8 }));
    await assertSucceeds(updateDoc(doc(as("admin"), W), { "roles.ann": "admin" }));
    await assertSucceeds(removeBatch(as("admin"), "bob"));
    await assertFails(getDoc(doc(as("bob"), `${W}/tasks/t1`)));
  });
  it("admins can't take over from the owner, add people directly or make a second owner", async () => {
    const db = as("admin");
    await assertFails(updateDoc(doc(db, W), { ownerId: "admin", "roles.admin": "owner" }));
    await assertFails(updateDoc(doc(db, W), { "roles.admin": "owner" }));
    await assertFails(updateDoc(doc(db, W), { "roles.owner": "member" }));
    await assertFails(removeBatch(db, "owner"));
    await assertFails(updateDoc(doc(db, W), { memberIds: arrayUnion("stranger"), "roles.stranger": "member" }));
  });
  it("members can leave, the owner can't", async () => {
    await assertSucceeds(removeBatch(as("bob"), "bob"));
    await assertFails(removeBatch(as("owner"), "owner"));
  });
  it("a member profile stays while its person is in the workspace, and keeps its address", async () => {
    await assertFails(deleteDoc(doc(as("admin"), `${W}/members/owner`)));
    await assertSucceeds(updateDoc(doc(as("ann"), `${W}/members/ann`), { title: "Designer" }));
    await assertFails(updateDoc(doc(as("ann"), `${W}/members/ann`), { email: mail("owner") }));
    await assertFails(updateDoc(doc(as("ann"), `${W}/members/bob`), { title: "x" }));
  });
  it("a workspace can't be deleted from the browser, which would leave its contents behind for whoever reuses the id", async () => {
    await assertFails(deleteDoc(doc(as("owner"), W)));
  });
});

describe("private channels and direct messages", () => {
  it("are hidden from others, by id and in lists", async () => {
    for (const c of ["secret", "dm_ann_bob"]) {
      const db = as("admin"); // not even an admin gets in
      await assertFails(getDoc(doc(db, `${W}/channels/${c}`)));
      await assertFails(getDoc(doc(db, `${W}/channels/${c}/messages/m1`)));
      await assertFails(getDocs(collection(db, `${W}/channels/${c}/messages`)));
      await assertFails(getDocs(collection(db, `${W}/channels/${c}/messages/m1/replies`)));
      await assertFails(setDoc(doc(db, `${W}/channels/${c}/messages/x`), message("admin")));
      await assertFails(updateDoc(doc(db, `${W}/channels/${c}`), { memberIds: arrayUnion("admin") }));
    }
    await assertFails(getDocs(collection(as("ann"), `${W}/channels`)));
    await assertSucceeds(getDocs(query(collection(as("bob"), `${W}/channels`), where("private", "==", false))));
    await assertSucceeds(getDocs(query(collection(as("bob"), `${W}/channels`), where("memberIds", "array-contains", "bob"))));
  });
  it("are open to the people in them", async () => {
    await assertSucceeds(getDocs(collection(as("ann"), `${W}/channels/secret/messages`)));
    await assertSucceeds(getDocs(collection(as("ann"), `${W}/channels/secret/messages/m1/replies`)));
    await assertSucceeds(getDoc(doc(as("bob"), `${W}/channels/dm_ann_bob/messages/m1`)));
  });
  it("keep their privacy setting", async () => {
    await assertFails(updateDoc(doc(as("ann"), `${W}/channels/secret`), { private: false }));
    await assertFails(updateDoc(doc(as("owner"), `${W}/channels/open`), { private: true }));
    await assertFails(updateDoc(doc(as("ann"), `${W}/channels/dm_ann_bob`), { memberIds: arrayUnion("admin") }));
    await assertFails(setDoc(doc(as("ann"), `${W}/channels/dm_ann_owner`), channel({ type: "dm", private: false, memberIds: ["ann", "owner"], createdBy: "ann" })));
  });
  it("direct messages can't be set up under someone else's id to listen in", async () => {
    const dm = (memberIds: string[], createdBy: string) => channel({ type: "dm", private: true, memberIds, createdBy, name: "" });
    await assertFails(setDoc(doc(as("ann"), `${W}/channels/dm_bob_owner`), dm(["ann", "bob"], "ann")));
    await assertFails(setDoc(doc(as("ann"), `${W}/channels/dm_bob_owner`), channel({ private: true, memberIds: ["ann", "bob", "owner"], createdBy: "ann" })));
    await assertFails(setDoc(doc(as("ann"), `${W}/channels/dm_ann_owner`), dm(["ann", "bob", "owner"], "ann")));
    await assertSucceeds(setDoc(doc(as("ann"), `${W}/channels/dm_ann_owner`), dm(["ann", "owner"], "ann")));
  });
});

describe("writing as yourself", () => {
  it("messages and replies", async () => {
    const db = as("bob");
    const at = `${W}/channels/open/messages`;
    await assertSucceeds(setDoc(doc(db, `${at}/x`), message("bob")));
    await assertFails(setDoc(doc(db, `${at}/y`), message("ann")));
    await assertFails(updateDoc(doc(db, `${at}/m1`), { text: "changed" }));
    await assertSucceeds(updateDoc(doc(db, `${at}/m1`), { "reactions.ok": ["bob"] }));
    await assertFails(deleteDoc(doc(db, `${at}/m1`)));
    await assertFails(updateDoc(doc(db, `${at}/m1/replies/r1`), { text: "changed" }));
    await assertSucceeds(deleteDoc(doc(as("admin"), `${at}/m1`)));
  });
  it("tasks and comments", async () => {
    const db = as("bob");
    await assertSucceeds(updateDoc(doc(db, `${W}/tasks/t1`), { title: "Better" }));
    await assertFails(updateDoc(doc(db, `${W}/tasks/t1`), { createdBy: "bob" }));
    await assertFails(updateDoc(doc(db, `${W}/tasks/t1`), { title: "" }));
    await assertFails(updateDoc(doc(db, `${W}/tasks/t1/comments/c1`), { text: "changed" }));
    await assertFails(setDoc(doc(db, `${W}/tasks/t1/comments/c2`), { authorId: "ann", text: "x", mentions: [], createdAt: serverTimestamp(), editedAt: null }));
    await assertFails(deleteDoc(doc(db, `${W}/spaces/s1`)));
    await assertSucceeds(deleteDoc(doc(as("admin"), `${W}/spaces/s1`)));
  });
  it("daily updates and time entries", async () => {
    const db = as("bob");
    await assertFails(updateDoc(doc(db, `${W}/updates/2026-01-05_ann`), { done: "nothing" }));
    await assertSucceeds(updateDoc(doc(db, `${W}/updates/2026-01-05_ann`), { "reactions.ok": ["bob"] }));
    await assertFails(setDoc(doc(db, `${W}/updates/2026-01-06_ann`), update("bob", "2026-01-06")));
    await assertFails(setDoc(doc(db, `${W}/updates/2026-01-06_ann`), update("ann", "2026-01-06")));
    await assertFails(updateDoc(doc(db, `${W}/timeEntries/e1`), { minutes: 500 }));
    await assertFails(deleteDoc(doc(db, `${W}/timeEntries/e1`)));
    await assertFails(setDoc(doc(db, `${W}/timeEntries/e2`), time("ann")));
  });
});

describe("notifications", () => {
  it("are private to the recipient", async () => {
    const mine = (db: Firestore, uid: string) => getDocs(query(collection(db, `${W}/notifications`), where("recipientId", "==", uid)));
    await assertSucceeds(mine(as("bob"), "bob"));
    await assertFails(mine(as("ann"), "bob"));
    await assertFails(getDoc(doc(as("owner"), `${W}/notifications/n1`)));
    await assertSucceeds(updateDoc(doc(as("bob"), `${W}/notifications/n1`), { read: true }));
    await assertFails(updateDoc(doc(as("bob"), `${W}/notifications/n1`), { title: "x" }));
  });
  it("are sent as yourself, to members only", async () => {
    const add = (over: object) => setDoc(doc(as("ann"), `${W}/notifications/n${Math.random()}`), note(over));
    await assertSucceeds(add({}));
    await assertFails(add({ actorId: "owner" }));
    await assertFails(add({ recipientId: "stranger" }));
    await assertFails(add({ emailedAt: 1 }));
  });
});
