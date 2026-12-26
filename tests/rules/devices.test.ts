import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, describe, it } from "vitest";

let env: RulesTestEnvironment;
const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const mine = "users/ann/devices/browser-1";
const device = { token: "token-of-ann-1", label: "Chrome on Windows", createdAt: 1, lastSeenAt: 2 };
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-gm-devices", firestore: { host: "127.0.0.1", port: 8080, rules: readFileSync("firestore.rules", "utf8") } });
  await env.clearFirestore(); // what an earlier run left would make "created once" fail
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), "workspaces/w"), { name: "W", ownerId: "ann", memberIds: ["ann", "bob"], roles: { ann: "owner", bob: "member" } });
    await setDoc(doc(c.firestore(), "pushTokens/hash"), { uid: "ann", deviceId: "browser-1" });
  });
});
afterAll(() => env.cleanup());

describe("devices", () => {
  it("belong to one person, teammates and strangers see nothing", async () => {
    await assertSucceeds(setDoc(doc(as("ann"), mine), device));
    await assertSucceeds(getDocs(collection(as("ann"), "users/ann/devices")));
    await assertSucceeds(updateDoc(doc(as("ann"), mine), { lastSeenAt: 3 }));
    for (const db of [as("bob"), env.unauthenticatedContext().firestore()]) {
      await assertFails(getDoc(doc(db, mine)));
      await assertFails(getDocs(collection(db, "users/ann/devices")));
      await assertFails(getDocs(collectionGroup(db, "devices")));
      await assertFails(updateDoc(doc(db, mine), { token: "token-of-bob-1" }));
      await assertFails(setDoc(doc(db, "users/ann/devices/browser-2"), device));
      await assertFails(deleteDoc(doc(db, mine)));
    }
    await assertSucceeds(deleteDoc(doc(as("ann"), mine)));
  });
  it("have a strict shape", async () => {
    const save = (over: object, id = "browser-3") => setDoc(doc(as("ann"), `users/ann/devices/${id}`), { ...device, ...over });
    await assertFails(save({ extra: true }));
    await assertFails(save({ token: "short" }));
    await assertFails(save({ token: "x".repeat(2001) }));
    await assertFails(save({ token: 12345678901 }));
    await assertFails(save({ label: "" }));
    await assertFails(save({ label: "x".repeat(81) }));
    await assertFails(save({ createdAt: "today" }));
    await assertFails(save({}, "short"));
    await assertFails(setDoc(doc(as("ann"), "users/ann/devices/browser-3"), { token: device.token }));
    await assertSucceeds(save({}));
    await assertFails(updateDoc(doc(as("ann"), "users/ann/devices/browser-3"), { lastSeenAt: null }));
  });
  it("the list of who holds a token is closed to every browser", async () => {
    await assertFails(getDoc(doc(as("ann"), "pushTokens/hash")));
    await assertFails(setDoc(doc(as("bob"), "pushTokens/hash"), { uid: "bob", deviceId: "browser-1" }));
  });
});

describe("the new kind of inbox item", () => {
  const item = { recipientId: "bob", actorId: "ann", kind: "update", title: "Ann shared today’s update", body: "", href: "updates?day=2026-01-05", read: false, createdAt: 1 };
  const path = "workspaces/w/notifications/update_2026-01-05_ann_bob";
  it("can be created once under the same id, and not marked as pushed by a browser", async () => {
    await assertFails(setDoc(doc(as("ann"), path), { ...item, pushedAt: 1 }));
    await assertFails(setDoc(doc(as("ann"), path), { ...item, kind: "due" }));
    await assertSucceeds(setDoc(doc(as("ann"), path), item));
    await assertFails(setDoc(doc(as("ann"), path), { ...item, title: "Again" }));
    await assertFails(updateDoc(doc(as("bob"), path), { pushedAt: 1 }));
    await assertSucceeds(updateDoc(doc(as("bob"), path), { read: true }));
  });
});
