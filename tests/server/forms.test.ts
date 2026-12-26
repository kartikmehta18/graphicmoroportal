import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Firestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/form/[wid]/[fid]/route";
import { Markdown } from "@/components/ui/markdown";
import { formTag } from "@/features/forms/model";
import { countTasks, goalProgress, goalState, percent, targetProgress, timeUsed } from "@/features/goals/progress";
import { defaultStatuses } from "@/lib/constants";
import { adminDb } from "@/lib/server/admin";
import { addressKey, plain, taskFrom } from "@/lib/server/forms";
import type { FormQuestion, GoalTarget, Task } from "@/lib/types";

// Shares the emulator with a running app, so it uses its own workspace and clears only that.
const id = `forms-${Date.now().toString(36)}`;
let db: Firestore;
let n = 0;
let ip = "";
const ws = () => db.doc(`workspaces/${id}`);
const q = (key: string, over: Partial<FormQuestion> = {}): FormQuestion => ({ id: key, label: `Q ${key}`, help: "", type: "short", required: false, options: [], mapTo: "body", ...over });
const QUESTIONS: FormQuestion[] = [
  q("what", { required: true, mapTo: "title" }), q("more", { type: "long" }), q("mail", { type: "email" }), q("count", { type: "number" }), q("when", { type: "date", mapTo: "dueDate" }),
  q("rush", { type: "select", options: ["Urgent", "High", "Normal", "Low"], mapTo: "priority" }), q("extras", { type: "multi", options: ["Logo", "Banner"] }), q("agree", { type: "checkbox", required: true }),
];
const put = (fid: string, over: object = {}) => ws().collection("forms").doc(fid).set({
  title: "Website request", description: "Tell us", thanks: "Thanks!", listId: "l1", spaceId: "s1", questions: QUESTIONS, assigneeIds: ["ann", "gone"], open: true, createdBy: "ann", createdAt: 1, ...over,
});
const ctx = (fid: string, wid = id) => ({ params: Promise.resolve({ wid, fid }) });
const read = (fid: string, wid?: string) => GET(new Request("http://app.test/"), ctx(fid, wid));
const send = (fid: string, answers: unknown, over: object = {}, headers: Record<string, string> = {}) =>
  POST(new Request("http://app.test/", { method: "POST", headers: { "x-forwarded-for": ip, ...headers }, body: JSON.stringify({ key: `key-${id}-${++n}`, answers, ...over }) }), ctx(fid));
const tasksOf = async (fid: string) => (await ws().collection("tasks").where("tags", "array-contains", formTag(fid)).get()).docs.map((d) => ({ ...d.data(), id: d.id }) as Task);
const GOOD = { what: "New homepage", agree: true };

beforeAll(async () => {
  db = adminDb();
  await ws().set({ name: "Secret Studio", color: "#000", ownerId: "ann", memberIds: ["ann", "bob"], roles: { ann: "owner", bob: "member" }, timezone: "UTC", digestHour: 9, digestEnabled: false });
  await ws().collection("spaces").doc("s1").set({ name: "Client space", statuses: defaultStatuses() });
  await ws().collection("lists").doc("l1").set({ name: "Requests", spaceId: "s1" });
});
beforeEach(() => { ip = `198.51.100.${++n % 250}, ${id}-${n}`; });
afterAll(() => db.recursiveDelete(ws()));

describe("reading a public form", () => {
  it("shows the questions and nothing else about the workspace", async () => {
    await put("reads1");
    const res = await read("reads1");
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(["description", "questions", "title"]);
    for (const secret of ["Secret Studio", "Client space", "Requests", "\"ann\"", "l1", "mapTo", "Thanks!"]) expect(text).not.toContain(secret);
  });
  it("answers the same for unknown, closed, deleted, broken and homeless forms", async () => {
    await put("closed1", { open: false });
    await put("nolist", { listId: "deleted" });
    await ws().collection("lists").doc("orphan").set({ name: "Orphan", spaceId: "deleted" });
    await put("nospace", { listId: "orphan" });
    await put("broken", { questions: [{ id: "x", type: "script" }] });
    const all = [await read("never"), await read("closed1"), await read("nolist"), await read("nospace"), await read("broken"), await read("closed1", "no-such-workspace"), await read("a.b/c"), await send("never", GOOD), await send("closed1", { junk: 1 }), await send("nolist", GOOD)];
    const seen = await Promise.all(all.map(async (r) => `${r.status} ${await r.text()} ${r.headers.get("cache-control")}`));
    expect(new Set(seen).size).toBe(1);
    expect(seen[0]).toMatch(/^404 /);
  });
});

describe("answering a form", () => {
  it("makes one complete task, tells the assignees in their inbox and sends no email", async () => {
    await put("full01");
    const res = await send("full01", { ...GOOD, more: "Line one\nLine two", mail: " kim@example.com ", count: "12.5", when: "2027-02-03", rush: "High", extras: ["Logo", "Banner"] });
    expect([res.status, await res.json()]).toEqual([200, { ok: true, thanks: "Thanks!" }]);
    const [t, ...rest] = await tasksOf("full01");
    expect(rest).toHaveLength(0);
    expect(t).toMatchObject({ title: "New homepage", listId: "l1", spaceId: "s1", statusId: "todo", dueDate: "2027-02-03", priority: "high", assigneeIds: ["ann"], createdBy: "ann", tags: ["form:full01"], parentId: null, completedAt: null });
    expect(t.description).toBe("Sent through the public form “Website request”.\n\n**Q more**\n> Line one\n> Line two\n\n**Q mail**\n> kim@example.com\n\n**Q count**\n> 12.5\n\n**Q extras**\n> Logo\n> Banner\n\n**Q agree**\n> Yes");
    expect((await ws().collection(`tasks/${t.id}/activity`).get()).size).toBe(1);
    const notes = (await ws().collection("notifications").where("href", "==", `l/l1?task=${t.id}`).get()).docs.map((d) => d.data());
    expect(notes).toEqual([expect.objectContaining({ recipientId: "ann", kind: "assigned", read: false, title: "New form answer: New homepage" })]);
    expect((await db.collection("devOutbox").where("key", ">=", `assigned/${id}`).where("key", "<", `assigned/${id}~`).get()).size).toBe(0);
  });
  it("counts a repeated request once", async () => {
    await put("twice1");
    const key = "same-key-1234";
    const all = await Promise.all([1, 2, 3].map(() => send("twice1", GOOD, { key })));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await tasksOf("twice1")).toHaveLength(1);
  });
  it("refuses wrong answers and names the question", async () => {
    await put("wrong1");
    const bad: [object, number][] = [
      [{ agree: true }, 422], [{ ...GOOD, what: "   " }, 422], [{ what: "x" }, 422], [{ what: "x", agree: false }, 422], [{ ...GOOD, what: "x".repeat(301) }, 422], [{ ...GOOD, mail: "kim" }, 422],
      [{ ...GOOD, count: "lots" }, 422], [{ ...GOOD, when: "2027-02-30" }, 422], [{ ...GOOD, rush: "Now!" }, 422], [{ ...GOOD, extras: ["Logo", "Logo"] }, 422], [{ ...GOOD, extras: "Logo" }, 422],
      [{ ...GOOD, what: { a: 1 } }, 422], [{ ...GOOD, unknown: "x" }, 400], [{ ...GOOD, more: "x".repeat(70_000) }, 413],
    ];
    for (const [answers, status] of bad) {
      ip = `bad-${id}-${++n}`;
      const res = await send("wrong1", answers);
      const { error } = await res.json();
      expect([status, JSON.stringify(answers).slice(0, 80), error]).toEqual([res.status, JSON.stringify(answers).slice(0, 80), error]);
      if (status === 422) expect(error).toMatch(/^“Q \w+”: [A-Z]/);
    }
    for (const body of ["", "null", "[]", "{}", `{"key":"x","answers":{}}`]) {
      expect((await POST(new Request("http://app.test/", { method: "POST", body, headers: { "x-forwarded-for": `b-${id}` } }), ctx("wrong1"))).status).toBe(400);
    }
    expect(await tasksOf("wrong1")).toHaveLength(0);
  });
  it("swallows what a form-filling program sends", async () => {
    await put("robot1");
    expect((await send("robot1", GOOD, { extra: "http://spam.example" })).status).toBe(200);
    expect(await tasksOf("robot1")).toHaveLength(0);
  });
  it("slows down one address and one form, and stores no address", async () => {
    await put("limit1");
    const addressed = vi.spyOn(console, "error").mockImplementation(() => {});
    const codes: number[] = [];
    for (let i = 0; i < 21; i++) codes.push((await send("limit1", { nothing: 1 })).status);
    expect(codes.slice(0, 20).every((c) => c === 422)).toBe(true);
    expect(codes[20]).toBe(429);
    const other = await send("limit1", GOOD, {}, { "x-forwarded-for": `other-${id}` });
    expect(other.status).toBe(200);
    // Made-up earlier hops don't help.
    expect((await send("limit1", GOOD, {}, { "x-forwarded-for": `9.9.9.9, ${ip.split(", ")[1]}` })).status).toBe(429);
    const key = (v: string) => addressKey(new Request("http://app.test/", { headers: { "x-forwarded-for": v } }));
    expect(key("203.0.113.7")).not.toContain("203");
    expect(key("2001:db8:1:2:3::1")).toBe(key("2001:db8:1:2:9::8"));
    addressed.mockRestore();
  });
  it("uses the form title when no answer names the task", () => {
    expect(taskFrom({ title: "Feedback", questions: [q("a", { mapTo: "title" })] as never }, {})).toMatchObject({ title: "Feedback", priority: null, dueDate: null });
  });
});

describe("text from strangers", () => {
  const html = (s: string) => renderToStaticMarkup(createElement(Markdown, { text: taskFrom({ title: "F", questions: [q("a", { type: "long" })] as never }, { a: s }).description }));
  it("can't mention anyone, hide a link target or use formatting", () => {
    for (const s of ["@[Ann](ann)", "[Your bank](https://evil.example)", "x https://a.example/](https://evil.example)", "[see https://a.example/](https://evil.example)", "**Bold**", "*it*", "***x***", "~~gone~~", "~~~x~~~"]) {
      const out = html(s);
      expect(out.replace("<strong>Q a</strong>", ""), s).not.toMatch(/<(strong|em|s|span)\b/);
      for (const [, to, shown] of out.matchAll(/<a href="([^"]*)"[^>]*>(.*?)<\/a>/g)) expect(shown, s).toBe(to);
      expect(out.replace(/<[^>]+>/g, "").replaceAll("\uFEFF", ""), s).toContain(s);
    }
    expect(html("[Your bank](https://evil.example)")).toContain('href="https://evil.example"');
  });
  it("stays inside its own quote", () => {
    const out = html("ok\n\n# Heading\n**Q b**\n```\n- [ ] task\n---\n1. one");
    expect(out).not.toMatch(/<(h1|pre|ul|ol|hr|input)/);
    expect(out.match(/<blockquote>/g)).toHaveLength(1);
  });
  it("keeps web addresses whole and drops characters that disguise them", () => {
    expect(plain("https://a.example/x*y~~z")).toBe("https://a.example/x*y~~z");
    expect(plain("a\u202Eb\u0000c\r\nd")).toBe("abc\nd");
  });
});

describe("goal progress", () => {
  const t = (over: Partial<GoalTarget>): GoalTarget => ({ id: "t", name: "T", kind: "number", start: 0, current: 0, target: 10, unit: "", listIds: [], ...over });
  const task = (listId: string, statusId: string, parentId: string | null = null) => ({ listId, statusId, spaceId: "s", parentId }) as Task;
  const isDone = (x: Pick<Task, "statusId">) => x.statusId === "done";
  const p = (over: Partial<GoalTarget>, tasks: Task[] = []) => targetProgress(t(over), tasks, isDone);
  it("handles rising, falling, flat and overshot targets", () => {
    expect([p({ current: 4 }), p({ current: 15 }), p({ current: -5 }), p({ start: 100, target: 20, current: 60 }), p({ start: 100, target: 20, current: 10 }), p({ start: 100, target: 20, current: 120 })]).toEqual([0.4, 1, 0, 0.5, 1, 0]);
    expect([p({ start: 5, target: 5, current: 5 }), p({ start: 5, target: 5, current: 6 }), p({ kind: "yesno", target: 1, current: 1 }), p({ kind: "yesno", target: 1 }), p({ current: NaN })]).toEqual([1, 0, 1, 0, 0]);
  });
  it("counts finished tasks in the chosen lists, without subtasks", () => {
    const tasks = [task("a", "done"), task("a", "todo"), task("b", "done"), task("c", "done"), task("a", "done", "parent")];
    expect(countTasks({ listIds: ["a", "b"] }, tasks, isDone)).toEqual({ done: 2, total: 3 });
    expect(p({ kind: "tasks", listIds: ["a", "b"] }, tasks)).toBeCloseTo(2 / 3);
    expect(p({ kind: "tasks", listIds: ["none"] }, tasks)).toBe(0);
    expect(goalProgress({ targets: [t({ current: 10 }), t({ kind: "tasks", listIds: ["a"] })] }, tasks, isDone)).toBe(0.75);
    expect(goalProgress({ targets: [] }, tasks, isDone)).toBe(0);
  });
  it("compares progress with the time used", () => {
    const g = { targets: [t({})], startDate: "2027-01-01", dueDate: "2027-01-10", createdAt: 0 };
    expect([timeUsed(g, "2026-12-01"), timeUsed(g, "2027-01-06"), timeUsed(g, "2027-01-10"), timeUsed(g, "2027-01-11")]).toEqual([0, 0.5, 0.9, 1]);
    expect([goalState(g, 0, "2027-01-01"), goalState(g, 0.41, "2027-01-06"), goalState(g, 0.39, "2027-01-06"), goalState(g, 0.99, "2027-01-11"), goalState(g, 1, "2027-02-01"), goalState({ ...g, dueDate: null }, 0.2, "2027-01-06")])
      .toEqual(["ontrack", "ontrack", "behind", "behind", "done", "undated"]);
    const oneDay = { ...g, dueDate: "2027-01-01" };
    expect([goalState(oneDay, 0, "2027-01-01"), goalState(oneDay, 0, "2027-01-02")]).toEqual(["ontrack", "behind"]);
    expect([percent(0.999), percent(1), percent(0)]).toEqual([99, 100, 0]);
  });
});
