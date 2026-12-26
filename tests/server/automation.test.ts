import { signInWithCredential, GoogleAuthProvider } from "firebase/auth";
import { getDoc, getDocs, query, updateDoc, where } from "firebase/firestore";
import type { Firestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { broken, check, describe as sentence, type Draft, type Names } from "@/lib/automation/describe";
import { dueDays, matching, MAX_PER_EVENT, plan, usable, type TaskEvent, type World } from "@/lib/automation/engine";
import { runDueAutomations } from "@/lib/automation/server";
import { defaultStatuses } from "@/lib/constants";
import { createAutomation, updateAutomation } from "@/lib/data/automations";
import { col, ref } from "@/lib/data/core";
import { createList, createSpace } from "@/lib/data/spaces";
import { activityCol, commentsCol, createTask, setStatus, toggleAssignee, updateTask } from "@/lib/data/tasks";
import { addTemplateTasks } from "@/lib/data/templates";
import { createWorkspace, ensureProfile } from "@/lib/data/workspaces";
import { shiftDay, today } from "@/lib/dates";
import { auth } from "@/lib/firebase";
import { fromSnap } from "@/lib/live";
import { adminDb } from "@/lib/server/admin";
import type { Automation, AutomationAction, AutomationTrigger, Recurrence, Task } from "@/lib/types";

const auto = (over: Partial<Automation>): Automation => ({ id: "a1", name: "Rule", enabled: true, spaceId: "s1", listId: null, trigger: { type: "created" }, conditions: [], actions: [{ type: "addTag", tag: "new" }], createdBy: "ann", createdAt: 1, ...over });
const task = (over: Partial<Task> = {}) => ({ id: "t1", listId: "l1", spaceId: "s1", parentId: null, title: "Edit [reel]", statusId: "todo", priority: null, assigneeIds: ["ann"], tags: ["Video"], startDate: null, dueDate: "2026-01-05", createdBy: "ann", completedAt: null, ...over }) as Task;
const world: World = {
  spaces: [{ id: "s1", statuses: defaultStatuses() }, { id: "s2", statuses: [{ id: "x1", name: "Backlog", color: "#000", kind: "open" }] }],
  lists: [{ id: "l1", spaceId: "s1", name: "Reels" }, { id: "l2", spaceId: "s1", name: "Archive" }, { id: "l9", spaceId: "s2", name: "Other" }],
  people: [{ id: "ann", name: "Ann" }, { id: "bob", name: "Bob" }], today: "2026-01-05", taskUrl: "http://app.test/t",
};
const fires = (trigger: AutomationTrigger, e: TaskEvent, t = task()) => matching([auto({ trigger })], [e], t, world).length === 1;

describe("matching", () => {
  it("compares the trigger with what happened", () => {
    const to = (type: string, kind: string | null = null) => ({ type: "status", to: type || null, toKind: kind }) as AutomationTrigger;
    expect(fires({ type: "created" }, { type: "created" })).toBe(true);
    expect(fires({ type: "created" }, { type: "assigned" })).toBe(false);
    expect(fires(to("done"), { type: "status", from: "todo", to: "done" })).toBe(true);
    expect(fires(to("done"), { type: "status", from: "todo", to: "doing" })).toBe(false);
    expect(fires(to("", "done"), { type: "status", from: "todo", to: "done" })).toBe(true);
    expect(fires(to("", "active"), { type: "status", from: "doing", to: "review" })).toBe(false);
    expect(fires(to(""), { type: "status", from: "doing", to: "review" })).toBe(true);
    expect(fires(to(""), { type: "status", from: "doing", to: "doing" })).toBe(false);
    expect(fires({ type: "priority", to: "urgent" }, { type: "priority", to: "high" })).toBe(false);
    expect(fires({ type: "priority", to: null }, { type: "priority", to: null })).toBe(true);
  });
  it("respects place, switch, conditions and subtasks", () => {
    const ok = (over: Partial<Automation>, t = task()) => matching([auto(over)], [{ type: "created" }], t, world).length === 1;
    expect(ok({ enabled: false })).toBe(false);
    expect(ok({ spaceId: "s2" })).toBe(false);
    expect(ok({ listId: "l2" })).toBe(false);
    expect(ok({ listId: "l1" })).toBe(true);
    expect(ok({}, task({ parentId: "p" }))).toBe(false);
    const c = (field: string, op: string, value: string) => ok({ conditions: [{ field, op, value }] as Automation["conditions"] });
    expect([c("tag", "is", "video"), c("tag", "isNot", "video"), c("priority", "is", "none"), c("assignee", "is", "ann"), c("assignee", "is", "none"), c("list", "isNot", "l2")]).toEqual([true, false, true, true, false, true]);
  });
  it("finds the due dates to act on today", () => {
    expect(dueDays(0, "2026-01-05")).toEqual(["2026-01-05", "2026-01-04", "2026-01-03"]);
    expect(dueDays(-3, "2026-01-05")[0]).toBe("2026-01-08");
    expect(dueDays(2, "2026-01-05")[0]).toBe("2026-01-03");
  });
  it("leaves out damaged documents", () => {
    expect(usable(auto({}))).toBe(true);
    for (const bad of [{ actions: [null] }, { actions: [{ type: "comment" }] }, { conditions: undefined }, { trigger: undefined }, { actions: [{ type: "explode" }] }, { trigger: { type: "due", offsetDays: "x" } }]) expect(usable(auto(bad as never))).toBe(false);
  });
});

describe("planning", () => {
  const go = (actions: AutomationAction[], t = task()) => plan([auto({ actions })], t, world);
  it("collects changes in order and skips what is already so", () => {
    const p = go([{ type: "setStatus", statusId: "review" }, { type: "setPriority", priority: "high" }, { type: "assign", userId: "bob" }, { type: "assign", userId: "ann" }, { type: "addTag", tag: "video" }, { type: "removeTag", tag: "VIDEO" }, { type: "setDue", inDays: 2 }, { type: "moveToList", listId: "l2" }]);
    expect(p.changes).toEqual({ statusId: "review", priority: "high", assigneeIds: ["ann", "bob"], tags: [], dueDate: "2026-01-07", startDate: null, listId: "l2", spaceId: "s1" });
    expect(p.assigned.map((x) => x.userId)).toEqual(["bob"]);
    expect(p.history[0]).toBe("moved this to In review (automation “Rule”)");
    expect(p.problems).toEqual([]);
  });
  it("starts in the first status of another space", () => {
    const p = go([{ type: "moveToList", listId: "l9" }]);
    expect(p.changes).toEqual({ listId: "l9", spaceId: "s2", statusId: "x1" });
    expect(p.status?.id).toBe("x1");
  });
  it("names the automation in everything it writes, and links the task", () => {
    const p = go([{ type: "comment", text: "Hi" }, { type: "notify", target: "assignees", userId: null, text: "Look" }, { type: "postToChannel", channelId: "c1", text: "Done" }]);
    expect(p.sends.map((s) => (s.kind === "notify" ? s.body : s.text))).toEqual(["Hi\n\nSent by the automation “Rule”.", "On “Edit [reel]”, from the automation “Rule”.", "Done\n\n[Edit  reel](http://app.test/t)\nSent by the automation “Rule”."]);
  });
  it("reports what is gone and still does the rest", () => {
    const p = go([{ type: "setStatus", statusId: "gone" }, { type: "assign", userId: "eve" }, { type: "moveToList", listId: "gone" }, { type: "notify", target: "user", userId: "eve", text: "x" }, { type: "addTag", tag: "ok" }]);
    expect(p.problems).toHaveLength(4);
    expect(p.changes).toEqual({ tags: ["Video", "ok"] });
  });
  it("stops after a fixed number of actions", () => {
    const many = Array.from({ length: 5 }, (_, i) => auto({ id: `a${i}`, actions: Array.from({ length: 10 }, (_, n) => ({ type: "addTag", tag: `${i}-${n}` }) as const) }));
    const p = plan(many, task({ tags: [] }), world);
    expect(p.changes.tags).toHaveLength(MAX_PER_EVENT);
    expect(p.problems).toHaveLength(1);
  });
});

describe("in words", () => {
  const n: Names = {
    space: (id) => ({ s1: "Studio" })[id] ?? null, list: (id) => (id === "l1" ? { name: "Reels", spaceId: "s1" } : id === "l9" ? { name: "Other", spaceId: "s2" } : null),
    status: (s, id) => (s === "s1" ? (defaultStatuses().find((x) => x.id === id)?.name ?? null) : null), person: (id) => ({ ann: "Ann" })[id] ?? null, channel: (id) => (id === "c1" ? { name: "general", private: false } : null),
  };
  it("summarises", () => {
    expect(sentence(auto({ listId: "l1", trigger: { type: "status", to: "done", toKind: null }, conditions: [{ field: "priority", op: "is", value: "high" }, { field: "tag", op: "isNot", value: "draft" }], actions: [{ type: "postToChannel", channelId: "c1", text: "Shipped" }, { type: "assign", userId: "ann" }] }), n))
      .toBe("When a task in Reels (Studio) moves to Done and its priority is high and it does not have the tag draft: post “Shipped” in #general and assign Ann.");
    expect(sentence(auto({ trigger: { type: "due", offsetDays: -1 } }), n)).toBe("1 day before the due date, when a task in Studio is still open: add the tag new.");
  });
  it("warns about missing things and checks a draft", () => {
    const bad = auto({ listId: "zz", trigger: { type: "status", to: "zz", toKind: null }, conditions: [{ field: "assignee", op: "is", value: "eve" }], actions: [{ type: "postToChannel", channelId: "zz", text: "x" }] });
    expect(broken(bad, n)).toHaveLength(4);
    expect(broken(auto({ spaceId: "zz" }), n)).toHaveLength(1);
    expect(broken(auto({}), n)).toEqual([]);
    expect(check(auto({}) as Draft, n)).toBeNull();
    expect(check(auto({ name: " ", actions: [{ type: "comment", text: " " }] }) as Draft, n)).toMatchObject({ name: expect.any(String), actions: { 0: expect.any(String) } });
    expect(check(auto({ actions: [{ type: "moveToList", listId: "l9" }, { type: "setStatus", statusId: "done" }] }) as Draft, n)?.actions[1]).toContain("before the move");
  });
});

/* ---------- With the emulator, the published rules and the functions the pages call ---------- */
const tag = Date.now().toString(36);
let admin: Firestore, wid = "", uid = "", spaceId = "", listId = "", other = "", general = "";
const statuses = defaultStatuses();
const st = (id: string) => statuses.find((s) => s.id === id)!;
const get = async (id: string) => fromSnap<Task>(await getDoc(ref(wid, "tasks", id)));
const add = (title: string, over: object = {}) => createTask(wid, { listId, spaceId, title, statusId: "todo", ...over });
const inSpace = async () => (await getDocs(query(col(wid, "tasks"), where("listId", "==", listId)))).docs.map((d) => fromSnap<Task>(d));
const until = async (ok: () => Promise<boolean>) => { for (let i = 0; i < 60; i++) { if (await ok()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error("It did not happen"); };
const make = (over: Partial<Automation>) => { const { name, enabled, spaceId: s, listId: l, trigger, conditions, actions } = auto({ spaceId, ...over }); return createAutomation(wid, { name, enabled, spaceId: s, listId: l, trigger, conditions, actions }); };
const daily: Recurrence = { every: 1, unit: "day", weekdays: [], from: "schedule", until: null };
let mails = 0;

beforeAll(async () => {
  admin = adminDb();
  const real = globalThis.fetch;
  vi.stubGlobal("location", { origin: "http://app.test" });
  vi.stubGlobal("fetch", (url: string | URL | Request, init?: RequestInit) => (typeof url === "string" && url.startsWith("/api/") ? (mails++, Promise.resolve(Response.json({ ok: true }))) : real(url, init)));
  const email = `auto-${tag}@example.com`;
  const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, name: "Ann", email_verified: true })));
  uid = user.uid;
  await ensureProfile(user);
  wid = await createWorkspace("Automation test");
  ({ spaceId, listId } = await createSpace(wid, "Studio", "#000"));
  other = await createList(wid, { spaceId, folderId: null, name: "Archive" });
  general = (await getDocs(query(col(wid, "channels"), where("private", "==", false)))).docs[0].id;
});
afterAll(async () => { vi.unstubAllGlobals(); await admin.recursiveDelete(admin.doc(`workspaces/${wid}`)); });

describe("repeating tasks", () => {
  it("finishing adds the next one once, whoever finishes it and however often", async () => {
    const day = shiftDay(today(), -3);
    const id = await add("Backup", { dueDate: day, startDate: shiftDay(day, -2), assigneeIds: [uid], tags: ["ops"] });
    await updateTask(wid, id, { recurrence: daily, checklist: [{ id: "c", text: "Copy", done: true }] });
    const sub = await add("Check it", { parentId: id, dueDate: day });
    await setStatus(wid, await get(sub), st("done"));
    const before = await get(id);
    await Promise.all([setStatus(wid, before, st("done")), setStatus(wid, before, st("done")), setStatus(wid, before, st("done"))]);
    const next = await get(`${id}-r1`);
    expect(next).toMatchObject({ title: "Backup", statusId: "todo", dueDate: shiftDay(today(), 1), startDate: shiftDay(today(), -1), assigneeIds: [uid], tags: ["ops"], completedAt: null, recurrence: { unit: "day" }, checklist: [{ done: false }] });
    expect(await get(id)).toMatchObject({ statusId: "done", recurrence: null });
    const subs = (await getDocs(query(col(wid, "tasks"), where("parentId", "==", next.id)))).docs.map((d) => fromSnap<Task>(d));
    expect(subs).toEqual([expect.objectContaining({ title: "Check it", statusId: "todo", completedAt: null, dueDate: next.dueDate })]);

    // Undo straight away takes the untouched next one back; finishing again brings exactly one.
    await setStatus(wid, { ...before, completedAt: null }, st("todo"));
    expect(await get(id)).toMatchObject({ statusId: "todo", completedAt: null, recurrence: { unit: "day" } });
    expect((await inSpace()).filter((t) => t.title === "Backup")).toHaveLength(1);
    expect((await inSpace()).filter((t) => t.title === "Check it")).toHaveLength(1);
    await setStatus(wid, before, st("done"));
    // Once someone works on the next one it stays, and the first no longer repeats.
    await updateTask(wid, `${id}-r1`, { title: "Backup 2" });
    await setStatus(wid, await get(id), st("todo"));
    await setStatus(wid, await get(id), st("done"));
    expect((await inSpace()).filter((t) => t.title.startsWith("Backup"))).toHaveLength(2);
    await setStatus(wid, await get(`${id}-r1`), st("done"));
    expect((await get(`${id}-r2`)).title).toBe("Backup 2");
  });
  it("ends at the end date", async () => {
    const id = await add("Last one", { dueDate: today() });
    await updateTask(wid, id, { recurrence: { ...daily, until: today() } });
    await setStatus(wid, await get(id), st("done"));
    expect((await getDoc(ref(wid, "tasks", `${id}-r1`))).exists()).toBe(false);
    expect((await get(id)).completedAt).toBeTruthy();
  });
});

describe("running after a change", () => {
  it("acts on creation, without setting off other automations", async () => {
    const first = await make({ name: "Sort", trigger: { type: "created" }, conditions: [{ field: "tag", op: "is", value: "bug" }], actions: [{ type: "setPriority", priority: "urgent" }, { type: "setStatus", statusId: "doing" }, { type: "comment", text: "Thanks" }] });
    const second = await make({ name: "Never", trigger: { type: "priority", to: "urgent" }, actions: [{ type: "addTag", tag: "loop" }] });
    const id = await add("Crash", { tags: ["bug"] });
    await until(async () => (await get(id)).commentCount === 1);
    await new Promise((r) => setTimeout(r, 300));
    expect(await get(id)).toMatchObject({ priority: "urgent", statusId: "doing", tags: ["bug"] });
    expect((await getDocs(commentsCol(wid, id))).docs[0].data()).toMatchObject({ authorId: uid, text: "Thanks\n\nSent by the automation “Sort”." });
    expect((await getDocs(activityCol(wid, id))).docs.map((d) => d.data().text)).toContain("changed priority to Urgent (automation “Sort”)");
    // The person's own change does set it off.
    const plain = await add("Plain");
    await updateTask(wid, plain, { priority: "urgent" });
    await until(async () => (await get(plain)).tags.includes("loop"));
    for (const a of [first, second]) await updateAutomation(wid, a, { enabled: false });
  });
  it("finishing: posts to the channel, moves the list, and a failing step does not undo the change", async () => {
    const a = await make({ name: "Ship", trigger: { type: "status", to: null, toKind: "done" }, actions: [{ type: "postToChannel", channelId: "gone", text: "x" }, { type: "postToChannel", channelId: general, text: "Shipped" }, { type: "moveToList", listId: other }] });
    const id = await add("Reel");
    const sub = await add("Cut", { parentId: id });
    await setStatus(wid, await get(id), st("done"));
    const posted = async () => (await admin.collection(`workspaces/${wid}/channels/${general}/messages`).get()).docs.map((d) => d.data());
    await until(async () => (await posted()).length === 1);
    expect((await posted())[0]).toMatchObject({ authorId: uid, text: `Shipped\n\n[Reel](http://app.test/w/${wid}/l/${listId}?task=${id})\nSent by the automation “Ship”.` });
    expect(await get(id)).toMatchObject({ statusId: "done", listId: other });
    expect((await get(sub)).listId).toBe(other);
    await updateAutomation(wid, a, { enabled: false });
  });
  it("assigning, and a repeating task finished by an automation", async () => {
    const a = await make({ name: "Assigned", trigger: { type: "assigned" }, actions: [{ type: "setStatus", statusId: "done" }] });
    const id = await add("Auto done", { dueDate: today() });
    await updateTask(wid, id, { recurrence: daily });
    await toggleAssignee(wid, await get(id), uid, "Ann");
    await until(async () => (await getDoc(ref(wid, "tasks", `${id}-r1`))).exists());
    expect(await get(id)).toMatchObject({ statusId: "done", recurrence: null });
    expect((await get(id)).completedAt).toBeTruthy();
    await updateAutomation(wid, a, { enabled: false });
  });
});

describe("due dates in the scheduled job", () => {
  const NOW = Date.parse("2026-03-10T12:00:00Z");
  const run = (now = NOW) => runDueAutomations(admin, now, wid);
  it("runs once per task and due date, only on open tasks, from the digest hour", async () => {
    await admin.doc(`workspaces/${wid}`).update({ timezone: "UTC", digestHour: 9 });
    const a = await make({ name: "Nudge", trigger: { type: "due", offsetDays: -1 }, actions: [{ type: "addTag", tag: "soon" }, { type: "comment", text: "Due tomorrow" }, { type: "notify", target: "creator", userId: null, text: "Due tomorrow" }, { type: "postToChannel", channelId: "gone", text: "x" }] });
    const id = await add("Due soon", { dueDate: "2026-03-11" });
    const late = await add("Missed run", { dueDate: "2026-03-09" });
    const old = await add("Long ago", { dueDate: "2026-02-01" });
    const closed = await add("Closed", { dueDate: "2026-03-11", statusId: "done", completedAt: 5 });
    expect((await run(Date.parse("2026-03-10T08:59:00Z"))).automations).toBe(0);
    const runs = await Promise.all([run(), run(), run()]);
    await run(NOW + 3_600_000);
    expect(runs.reduce((n, r) => n + r.automations, 0)).toBe(2);
    expect(await get(id)).toMatchObject({ tags: ["soon"], commentCount: 1 });
    expect((await get(late)).tags).toEqual(["soon"]);
    for (const x of [old, closed]) expect((await get(x)).tags).toEqual([]);
    const notes = (await admin.collection(`workspaces/${wid}/notifications`).where("kind", "==", "due").get()).docs.map((d) => d.data());
    expect(notes.filter((n) => n.title === "Due tomorrow")).toHaveLength(2);
    expect(notes.find((n) => n.title.includes("did not finish"))).toMatchObject({ recipientId: uid, href: "automations" });
    // A new due date is a new occasion.
    await updateTask(wid, id, { dueDate: "2026-03-12", tags: [] });
    expect((await run(NOW + 86_400_000)).automations).toBe(1);
    await updateAutomation(wid, a, { enabled: false });
  });
  it("finishes a repeating task and adds the next one", async () => {
    const a = await make({ name: "Close", listId: other, trigger: { type: "due", offsetDays: 0 }, actions: [{ type: "setStatus", statusId: "done" }] });
    const id = await add("Standup notes", { dueDate: "2026-03-10", listId: other });
    await updateTask(wid, id, { recurrence: daily });
    await add("Point", { parentId: id, listId: other });
    expect(await run()).toEqual({ automations: 1, errors: 0 });
    expect(await get(id)).toMatchObject({ statusId: "done", recurrence: null });
    expect(await get(`${id}-r1`)).toMatchObject({ dueDate: "2026-03-11", statusId: "todo", createdBy: uid, recurrence: { unit: "day" } });
    expect((await getDocs(query(col(wid, "tasks"), where("parentId", "==", `${id}-r1`)))).size).toBe(1);
    await updateAutomation(wid, a, { enabled: false });
  });
  it("does nothing for someone who left, and stays out of private channels", async () => {
    const actions: AutomationAction[] = [{ type: "postToChannel", channelId: "secret", text: "psst" }];
    await admin.doc(`workspaces/${wid}/channels/secret`).set({ type: "channel", name: "secret", private: true, memberIds: ["someone"], createdBy: "someone" });
    await admin.doc(`workspaces/${wid}/automations/ghost`).set({ ...auto({ spaceId, trigger: { type: "due", offsetDays: 0 }, actions, conditions: [{ field: "tag", op: "is", value: "ghost" }], createdBy: "left-long-ago" }) });
    const id = await add("Ghost", { dueDate: "2026-03-10", tags: ["ghost"] });
    expect((await run()).automations).toBe(0);
    await admin.doc(`workspaces/${wid}/automations/ghost`).update({ createdBy: uid });
    expect((await run()).automations).toBe(1);
    expect((await admin.collection(`workspaces/${wid}/channels/secret/messages`).get()).size).toBe(0);
    await updateDoc(ref(wid, "tasks", id), { statusId: "done", completedAt: 1 });
  });
});

it("a template adds its tasks with subtasks, checklist and dates", async () => {
  const [id] = await addTemplateTasks(wid, { listId, spaceId, statusId: "todo" }, [{ title: "Logo", description: "d", priority: "high", tags: ["brand"], estimateMinutes: 60, checklist: ["Brief"], dueInDays: 3, subtasks: [{ title: "Sketch", dueInDays: 1 }, { title: "Refine", dueInDays: null }] }], "2026-05-01", { assigneeIds: [uid] });
  expect(await get(id)).toMatchObject({ title: "Logo", dueDate: "2026-05-04", assigneeIds: [uid], priority: "high", checklist: [{ text: "Brief", done: false }] });
  const subs = (await getDocs(query(col(wid, "tasks"), where("parentId", "==", id)))).docs.map((d) => fromSnap<Task>(d)).sort((a, b) => a.order - b.order);
  expect(subs.map((s) => [s.title, s.dueDate])).toEqual([["Sketch", "2026-05-02"], ["Refine", null]]);
  expect(mails).toBe(0); // nobody is told about their own changes
});
