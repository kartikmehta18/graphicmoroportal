import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CLEAR_KINDS } from "@/lib/clear-kinds";
import { defaultStatuses } from "@/lib/constants";
import { adminDb } from "@/lib/server/admin";
import { clearOld, countOld } from "@/lib/server/clear";

let db: Firestore;
let id: string;
const ws = () => db.doc(`workspaces/${id}`);
const put = (path: string, data: object) => ws().firestore.doc(`${ws().path}/${path}`).set(data);
const names = async (path: string) => (await ws().collection(path).get()).docs.map((d) => d.id).sort();
const at = (iso: string) => Timestamp.fromMillis(Date.parse(iso));
const ms = (iso: string) => Date.parse(iso);
const all = CLEAR_KINDS.map((k) => k.id);
// 1 to 31 March in India: from 28 Feb 18:30 UTC up to 31 March 18:30 UTC.
const march = { from: "2026-03-01", to: "2026-03-31", timezone: "Asia/Kolkata" };
const IN = "2026-03-10T12:00:00Z", BEFORE = "2026-02-28T18:29:59Z", FIRST = "2026-02-28T18:30:00Z", LAST = "2026-03-31T18:29:59Z", AFTER = "2026-03-31T18:30:00Z";
const task = (key: string, over: object = {}) => put(`tasks/${key}`, { title: key, spaceId: "s", listId: "l", statusId: "todo", parentId: null, completedAt: null, createdAt: at(IN), ...over });

beforeEach(async () => {
  db = adminDb();
  id = `clear-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  await ws().set({ name: "Clear" });
  await put("spaces/s", { name: "S", statuses: defaultStatuses() });
});
afterEach(() => db.recursiveDelete(ws()));

describe("clearing by date", () => {
  it("takes finished tasks with everything in them, and leaves the rest", async () => {
    await task("first", { completedAt: ms(FIRST) });
    await task("last", { completedAt: ms(LAST) });
    await task("before", { completedAt: ms(BEFORE) });
    await task("after", { completedAt: ms(AFTER) });
    await task("open");
    await task("sub-of-first", { parentId: "first", createdAt: at(AFTER) });
    await task("sub-of-open", { parentId: "open", completedAt: ms(IN) });
    for (const t of ["first", "sub-of-first", "open"]) {
      await put(`tasks/${t}/comments/c`, { text: "x" });
      await put(`tasks/${t}/activity/a`, { text: "x" });
    }
    expect(await countOld(ws(), ["finished"], march)).toEqual({ finished: 2 });
    expect(await names("tasks")).toHaveLength(7); // counting only looks
    expect(await clearOld(ws(), ["finished"], march)).toEqual({ deleted: { finished: 2 }, done: true });
    expect(await names("tasks")).toEqual(["after", "before", "open", "sub-of-open"]);
    for (const t of ["first", "sub-of-first"]) expect([...await names(`tasks/${t}/comments`), ...await names(`tasks/${t}/activity`)]).toEqual([]);
    expect(await names("tasks/open/comments")).toEqual(["c"]);
  });
  it("takes unfinished tasks by the day they were made, but none that sit in a done column", async () => {
    await task("old");
    await task("sub", { parentId: "old", completedAt: ms(IN) });
    await task("new", { createdAt: at(AFTER) });
    await task("finished", { completedAt: ms(AFTER) });
    await task("in-done", { statusId: "done" });
    expect(await countOld(ws(), ["unfinished"], march)).toEqual({ unfinished: 1 });
    expect((await clearOld(ws(), ["unfinished"], march)).deleted).toEqual({ unfinished: 1 });
    expect(await names("tasks")).toEqual(["finished", "in-done", "new"]);
  });
  it("clears messages with their replies in every channel, and keeps the channels", async () => {
    for (const c of ["general", "dm_a_b"]) {
      await put(`channels/${c}`, { name: c, private: c !== "general" });
      await put(`channels/${c}/messages/old`, { createdAt: at(IN), replyCount: 1, lastReplyAt: at(AFTER) });
      await put(`channels/${c}/messages/old/replies/r`, { createdAt: at(AFTER) });
      await put(`channels/${c}/messages/new`, { createdAt: at(AFTER), replyCount: 1 });
      await put(`channels/${c}/messages/new/replies/r`, { createdAt: at(AFTER) });
    }
    expect(await countOld(ws(), ["messages"], march)).toEqual({ messages: 2 });
    expect((await clearOld(ws(), ["messages"], march)).deleted).toEqual({ messages: 2 });
    for (const c of ["general", "dm_a_b"]) {
      expect(await names(`channels/${c}/messages`)).toEqual(["new"]);
      expect(await names(`channels/${c}/messages/old/replies`)).toEqual([]);
      expect(await names(`channels/${c}/messages/new/replies`)).toEqual(["r"]);
    }
    expect(await names("channels")).toEqual(["dm_a_b", "general"]);
  });
  it("tells published posts from the others", async () => {
    const post = (key: string, over: object) => put(`posts/${key}`, { status: "draft", scheduledAt: null, publishedAt: null, createdAt: at(IN), ...over });
    await post("out", { status: "published", scheduledAt: ms(BEFORE), publishedAt: ms(IN) });
    await post("out-later", { status: "published", scheduledAt: ms(IN), publishedAt: ms(AFTER) });
    await post("out-undated", { status: "published", scheduledAt: ms(IN) });
    await post("idea", { status: "idea" });
    await post("missed", { status: "scheduled", scheduledAt: ms(IN) });
    await post("planned", { status: "scheduled", scheduledAt: ms(AFTER) });
    expect(await countOld(ws(), ["published", "unpublished"], march)).toEqual({ published: 2, unpublished: 2 });
    await clearOld(ws(), ["unpublished"], march);
    expect(await names("posts")).toEqual(["out", "out-later", "out-undated", "planned"]);
    await clearOld(ws(), ["published"], march);
    expect(await names("posts")).toEqual(["out-later", "planned"]);
  });
  it("clears updates, time and notifications, but no running timer", async () => {
    for (const day of ["2026-02-28", "2026-03-01", "2026-03-31", "2026-04-01"]) {
      await put(`updates/${day}_a`, { day });
      await put(`timeEntries/${day}`, { day, endedAt: 1 });
    }
    await put("timeEntries/running", { day: "2026-03-10", endedAt: null });
    await put("notifications/old", { createdAt: at(IN) });
    await put("notifications/new", { createdAt: at(AFTER) });
    await clearOld(ws(), ["updates", "time", "notifications"], march);
    expect(await names("updates")).toEqual(["2026-02-28_a", "2026-04-01_a"]);
    expect(await names("timeEntries")).toEqual(["2026-02-28", "2026-04-01", "running"]);
    expect(await names("notifications")).toEqual(["new"]);
  });
  it("touches only what was chosen, and without a first day goes back to the beginning", async () => {
    await put("updates/2019-01-01_a", { day: "2019-01-01" });
    await put("notifications/n", { createdAt: at("2019-01-01T00:00:00Z") });
    await clearOld(ws(), ["updates"], march);
    expect(await names("updates")).toHaveLength(1);
    expect((await clearOld(ws(), ["updates"], { ...march, from: null })).deleted).toEqual({ updates: 1 });
    expect(await names("notifications")).toEqual(["n"]);
    expect((await clearOld(ws(), all, { ...march, from: null })).deleted).toEqual({ notifications: 1 });
    expect(await names("spaces")).toEqual(["s"]);
  });
  it("works in steps and gets through more than one page", async () => {
    const b = db.batch();
    for (let i = 0; i < 90; i++) b.set(ws().collection("tasks").doc(`t${i}`), { parentId: null, completedAt: ms(IN) + i });
    for (let i = 0; i < 45; i++) b.set(ws().collection("tasks").doc(`kept${i}`), { parentId: "elsewhere", completedAt: ms(IN) - i });
    for (let i = 0; i < 350; i++) b.set(ws().collection("notifications").doc(`n${i}`), { createdAt: at(IN) });
    await b.commit();
    let steps = 0;
    const sum = { finished: 0, notifications: 0 };
    for (let done = false; !done; steps++) {
      const r = await clearOld(ws(), ["finished", "notifications"], march, 0);
      sum.finished += r.deleted.finished ?? 0;
      sum.notifications += r.deleted.notifications ?? 0;
      done = r.done;
      expect(steps).toBeLessThan(12);
    }
    expect(sum).toEqual({ finished: 90, notifications: 350 });
    expect(steps).toBeGreaterThan(3);
    expect(await names("tasks")).toHaveLength(45);
  });
});
