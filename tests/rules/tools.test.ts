import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, describe, it } from "vitest";

let env: RulesTestEnvironment;
const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-gm-extras", firestore: { host: "127.0.0.1", port: 8080, rules: readFileSync("firestore.rules", "utf8") } });
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), "workspaces/w"), { name: "W", ownerId: "owner", memberIds: ["owner", "ann", "bob"], roles: { owner: "owner", ann: "member", bob: "member" } });
  });
});
afterAll(() => env.cleanup());

const item = { type: "note", x: 0, y: 0, w: 160, h: 160, z: 1, color: "yellow", text: "", points: [], fromId: null, toId: null, taskId: null, createdBy: "ann" };
const field = { name: "Budget", type: "money", options: [], currency: "INR", spaceId: null, order: 1, createdBy: "ann" };
/** What a document of that kind needs besides a name and its creator. */
const needs: Record<string, object> = { dashboards: { widgets: [] }, fields: field };

describe("extra tools", () => {
  for (const tool of ["goals", "dashboards", "boards", "templates", "fields", "automations", "forms"]) {
    const controlled = ["fields", "automations", "forms"].includes(tool);
    it(`${tool}: members create, outsiders see nothing, ${controlled ? "only the creator or an admin edits" : "everyone edits"}`, async () => {
      const path = `workspaces/w/${tool}/x`;
      await assertSucceeds(setDoc(doc(as("ann"), path), { ...needs[tool], name: "X", createdBy: "ann" }));
      await assertFails(setDoc(doc(as("bob"), `workspaces/w/${tool}/y`), { ...needs[tool], name: "Y", createdBy: "ann" }));
      await assertSucceeds(getDocs(collection(as("bob"), `workspaces/w/${tool}`)));
      await assertFails(getDocs(collection(as("eve"), `workspaces/w/${tool}`)));
      await assertFails(setDoc(doc(as("eve"), `workspaces/w/${tool}/z`), { ...needs[tool], name: "Z", createdBy: "eve" }));
      const edit = updateDoc(doc(as("bob"), path), { name: "New" });
      await (controlled ? assertFails(edit) : assertSucceeds(edit));
      await assertFails(updateDoc(doc(as("owner"), path), { createdBy: "owner" }));
      await assertSucceeds(updateDoc(doc(as("owner"), path), { name: "By admin" }));
      await assertFails(deleteDoc(doc(as("bob"), path)));
      await assertSucceeds(deleteDoc(doc(as("ann"), path)));
    });
  }
  it("whiteboard items: members only, made as yourself", async () => {
    await assertSucceeds(setDoc(doc(as("ann"), "workspaces/w/boards/b/items/i"), item));
    await assertSucceeds(updateDoc(doc(as("bob"), "workspaces/w/boards/b/items/i"), { x: 5 }));
    await assertFails(setDoc(doc(as("bob"), "workspaces/w/boards/b/items/j"), item));
    await assertFails(getDocs(collection(as("eve"), "workspaces/w/boards/b/items")));
  });
  it("whiteboard items: only well-formed ones", async () => {
    const put = (data: object) => setDoc(doc(as("ann"), "workspaces/w/boards/b/items/k"), { ...item, ...data });
    for (const bad of [{ type: "iframe" }, { x: "1" }, { w: -1 }, { z: null }, { color: 5 }, { text: "x".repeat(10_001) }, { points: "1,2" }, { points: Array(4001).fill(0) }, { taskId: 7 }, { fromId: "" }, { html: "<b>" }]) await assertFails(put(bad));
    for (const good of [{}, { type: "arrow", points: [0, 0, 5.5, 5], fromId: "i" }, { type: "task", taskId: "t1" }]) { await assertSucceeds(put(good)); await assertSucceeds(deleteDoc(doc(as("bob"), "workspaces/w/boards/b/items/k"))); }
    await assertFails(updateDoc(doc(as("bob"), "workspaces/w/boards/b/items/i"), { points: null }));
  });
  it("dashboards and whiteboards: only well-formed ones", async () => {
    const put = (path: string, data: object) => setDoc(doc(as("ann"), `workspaces/w/${path}`), { name: "X", createdBy: "ann", ...data });
    for (const bad of [{}, { widgets: null }, { widgets: Array(41).fill({}) }, { widgets: [], name: "" }, { widgets: [], extra: 1 }]) await assertFails(put("dashboards/d", bad));
    for (const bad of [{ name: "" }, { name: 3 }, { items: [] }]) await assertFails(put("boards/bb", bad));
  });
  it("custom fields: only well-formed ones, and the type is fixed", async () => {
    const put = (data: object) => setDoc(doc(as("ann"), "workspaces/w/fields/f"), data);
    for (const bad of [{ name: "" }, { name: 5 }, { type: "formula" }, { options: "a" }, { options: Array(51).fill({}) }, { currency: "RUPEES" }, { spaceId: 3 }, { order: "1" }, { script: "x" }]) await assertFails(put({ ...field, ...bad }));
    await assertSucceeds(put(field));
    await assertSucceeds(updateDoc(doc(as("ann"), "workspaces/w/fields/f"), { currency: "USD", spaceId: "s1", options: [{ id: "a", label: "A", color: "#111111" }] }));
    await assertFails(updateDoc(doc(as("ann"), "workspaces/w/fields/f"), { type: "text" }));
    await assertFails(updateDoc(doc(as("owner"), "workspaces/w/fields/f"), { options: null }));
    await assertFails(updateDoc(doc(as("bob"), "workspaces/w/fields/f"), { order: 2 }));
    await assertSucceeds(deleteDoc(doc(as("owner"), "workspaces/w/fields/f")));
  });
  it("unknown collections stay closed", async () => {
    await assertFails(setDoc(doc(as("ann"), "workspaces/w/secrets/s"), { createdBy: "ann" }));
    await assertFails(getDocs(collection(as("ann"), "workspaces/w/jobRuns")));
  });
});
