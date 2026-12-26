import { daysBetween, toDay } from "@/lib/dates";
import type { Day, Goal, GoalTarget, Task } from "@/lib/types";

/** Pure sums, so other pages can show the same progress. */
export type GoalState = "done" | "behind" | "ontrack" | "undated";
export const SLACK = 0.1;
export type IsDone = (t: Pick<Task, "spaceId" | "statusId">) => boolean;

const clamp = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
/** Finished and total tasks in the chosen lists. Subtasks are part of their task and don't count on their own. */
export function countTasks(t: Pick<GoalTarget, "listIds">, tasks: Task[], isDone: IsDone) {
  const inside = tasks.filter((x) => !x.parentId && t.listIds.includes(x.listId));
  return { done: inside.filter(isDone).length, total: inside.length };
}
/** 0 to 1. Works for falling targets too. With start equal to target, only being exactly there counts. */
export function targetProgress(t: GoalTarget, tasks: Task[], isDone: IsDone): number {
  if (t.kind === "tasks") {
    const { done, total } = countTasks(t, tasks, isDone);
    return total ? done / total : 0;
  }
  if (t.kind === "yesno") return t.current ? 1 : 0;
  if (t.start === t.target) return t.current === t.target ? 1 : 0;
  return clamp((t.current - t.start) / (t.target - t.start));
}
/** The plain average of its targets. */
export const goalProgress = (g: Pick<Goal, "targets">, tasks: Task[], isDone: IsDone): number =>
  g.targets.length ? g.targets.reduce((n, t) => n + targetProgress(t, tasks, isDone), 0) / g.targets.length : 0;

export const startOf = (g: Pick<Goal, "startDate" | "createdAt">): Day => g.startDate ?? toDay(g.createdAt);
/** Share of the days that have passed, 0 to 1. The due date itself still counts as time left. Null without a due date. */
export function timeUsed(g: Pick<Goal, "startDate" | "dueDate" | "createdAt">, day: Day): number | null {
  if (!g.dueDate || !day) return null;
  if (day > g.dueDate) return 1;
  return clamp(daysBetween(startOf(g), day) / (daysBetween(startOf(g), g.dueDate) + 1));
}
export function goalState(g: Pick<Goal, "targets" | "startDate" | "dueDate" | "createdAt">, progress: number, day: Day): GoalState {
  if (g.targets.length && progress >= 1) return "done";
  const used = timeUsed(g, day);
  if (used === null) return "undated";
  // A finished period with something still open is behind, however little is missing.
  return used >= 1 || progress < used - SLACK ? "behind" : "ontrack";
}
/** Shown in full numbers, but never 100% before everything is done. */
export const percent = (n: number) => (n >= 1 ? 100 : Math.min(99, Math.round(n * 100)));

export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "AUD", "CAD", "SGD", "JPY"];
export function amount(t: Pick<GoalTarget, "kind" | "unit">, n: number): string {
  if (t.kind === "money") {
    try { return new Intl.NumberFormat("en", { style: "currency", currency: t.unit, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n); } catch { /* not a currency code */ }
  }
  return `${n.toLocaleString("en", { maximumFractionDigits: 2 })}${t.unit ? ` ${t.unit}` : ""}`;
}
