import { describe, expect, it } from "vitest";
import { defaultStatuses } from "@/lib/constants";
import { cleanRepeat, describeRepeat, nextDay, nextId, planNext } from "@/lib/recurrence";
import type { Recurrence, Task } from "@/lib/types";

const rule = (over: Partial<Recurrence>): Recurrence => ({ every: 1, unit: "day", weekdays: [], from: "schedule", until: null, ...over });
const chain = (base: string, r: Recurrence, n: number) => {
  const out: string[] = [];
  let task = { startDate: null, dueDate: base, checklist: [], recurrence: r } as unknown as Task;
  for (let i = 0; i < n; i++) {
    const next = planNext(task, defaultStatuses(), task.dueDate!)!;
    out.push(next.day);
    task = { ...task, ...next.data };
  }
  return out;
};

describe("next day", () => {
  it("counts days from the due date, and lands after today when the task is late", () => {
    expect(nextDay("2026-01-05", rule({}), "2026-01-05")).toBe("2026-01-06");
    expect(nextDay("2026-01-05", rule({ every: 3 }), "2026-01-05")).toBe("2026-01-08");
    expect(nextDay("2026-01-05", rule({ every: 3 }), "2026-01-08")).toBe("2026-01-11");
    expect(nextDay("2026-01-05", rule({ every: 3 }), "2026-01-10")).toBe("2026-01-11");
    expect(nextDay("2020-01-01", rule({}), "2026-01-10")).toBe("2026-01-11");
  });
  it("goes past the due date when the task is finished early", () => {
    expect(nextDay("2026-01-09", rule({ unit: "week" }), "2026-01-07")).toBe("2026-01-16");
    expect(nextDay("2026-02-15", rule({ unit: "month" }), "2026-01-20")).toBe("2026-03-15");
  });
  it("counts from the day it was finished", () => {
    expect(nextDay("2026-01-01", rule({ every: 10, from: "completion" }), "2026-01-20")).toBe("2026-01-30");
    expect(nextDay("2026-01-01", rule({ unit: "month", from: "completion" }), "2026-01-31")).toBe("2026-02-28");
    expect(nextDay("2026-01-01", rule({ unit: "week", every: 2, from: "completion" }), "2026-01-20")).toBe("2026-02-03");
  });
  it("walks through several weekdays, and skips weeks in between", () => {
    const mwf = rule({ unit: "week", weekdays: [1, 3, 5] });
    expect(chain("2026-01-05", mwf, 4)).toEqual(["2026-01-07", "2026-01-09", "2026-01-12", "2026-01-14"]);
    expect(chain("2026-01-05", rule({ unit: "week", every: 2, weekdays: [1, 0] }), 4)).toEqual(["2026-01-11", "2026-01-19", "2026-01-25", "2026-02-02"]);
    expect(nextDay("2026-01-02", rule({ unit: "week", weekdays: [1, 2, 3, 4, 5] }), "2026-01-02")).toBe("2026-01-05");
    expect(nextDay("2026-01-05", mwf, "2026-01-22")).toBe("2026-01-23");
  });
  it("keeps month ends", () => {
    expect(chain("2026-01-31", rule({ unit: "month" }), 4)).toEqual(["2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
    expect(chain("2028-01-30", rule({ unit: "month" }), 2)).toEqual(["2028-02-29", "2028-03-30"]);
    expect(chain("2028-02-29", rule({ unit: "month", every: 12 }), 4)).toEqual(["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
    expect(nextDay("2026-01-31", rule({ unit: "month" }), "2026-04-30")).toBe("2026-05-31");
    expect(nextDay("2026-11-30", rule({ unit: "month", every: 3 }), "2026-11-30")).toBe("2027-02-28");
  });
  it("follows a due date that was moved by hand", () => {
    expect(nextDay("2026-02-15", rule({ unit: "month", monthDay: 31 }), "2026-02-15")).toBe("2026-03-15");
  });
  it("stops at the end date", () => {
    const r = rule({ unit: "week", until: "2026-01-19" });
    expect(nextDay("2026-01-12", r, "2026-01-12")).toBe("2026-01-19");
    expect(nextDay("2026-01-19", r, "2026-01-19")).toBeNull();
    expect(nextDay("2026-01-05", r, "2026-03-01")).toBeNull();
  });
});

describe("next task", () => {
  const task = {
    title: "Weekly report", statusId: "done", startDate: "2026-01-03", dueDate: "2026-01-05", completedAt: 5, commentCount: 2, blockedBy: ["x"], tags: ["a"], assigneeIds: ["ann"], custom: { f: 1 },
    checklist: [{ id: "1", text: "Send", done: true }], recurrence: rule({ unit: "week" }),
  } as unknown as Task;
  it("starts over and keeps the gap between start and due", () => {
    const { day, data, shift } = planNext(task, defaultStatuses(), "2026-01-06")!;
    expect([day, shift]).toEqual(["2026-01-12", 7]);
    expect(data).toMatchObject({ statusId: "todo", startDate: "2026-01-10", dueDate: "2026-01-12", completedAt: null, commentCount: 0, blockedBy: [], tags: ["a"], assigneeIds: ["ann"], custom: { f: 1 }, recurrence: { unit: "week" } });
    expect(data.checklist).toEqual([{ id: "1", text: "Send", done: false }]);
  });
  it("works with only a start date, and without dates", () => {
    expect(planNext({ ...task, dueDate: null }, defaultStatuses(), "2026-01-03")!.data).toMatchObject({ startDate: "2026-01-10", dueDate: null });
    expect(planNext({ ...task, dueDate: null, startDate: null }, defaultStatuses(), "2026-01-03")!.data).toMatchObject({ startDate: null, dueDate: "2026-01-10" });
  });
  it("makes nothing for tasks that do not repeat, have ended, or hold a damaged value", () => {
    for (const recurrence of [null, undefined, rule({ until: "2026-01-01" }), { unit: "year" } as unknown as Recurrence]) expect(planNext({ ...task, recurrence }, defaultStatuses(), "2026-01-06")).toBeNull();
    expect(cleanRepeat({ unit: "week", every: -4, weekdays: [9, 2] } as unknown as Recurrence)).toMatchObject({ every: 1, weekdays: [2], from: "schedule", until: null });
  });
  it("gives every position in the chain its own id", () => {
    expect([nextId("abc"), nextId("abc-r1"), nextId("abc-r9")]).toEqual(["abc-r1", "abc-r2", "abc-r10"]);
  });
});
it("describes the rule in words", () => {
  expect(describeRepeat(rule({}))).toBe("Every day");
  expect(describeRepeat(rule({ unit: "week", weekdays: [1, 2, 3, 4, 5] }))).toBe("Every weekday");
  expect(describeRepeat(rule({ unit: "week", every: 2, weekdays: [4, 1], until: "2027-03-03" }))).toBe("Every 2 weeks on Mon and Thu, until 3 Mar 2027");
  expect(describeRepeat(rule({ unit: "month", from: "completion" }))).toBe("Every month, counted from when it is finished");
});
