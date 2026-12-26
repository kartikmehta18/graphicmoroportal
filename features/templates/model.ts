import { daysBetween, toDay } from "@/lib/dates";
import type { Day, Task, Template, TemplateTask } from "@/lib/types";

export const MAX_TASKS = 200;
export type TemplateContent = Pick<Template, "name" | "description" | "kind" | "tasks">;

const earliest = (days: (Day | null)[]) => days.filter((d): d is Day => !!d).sort()[0];
/**
 * Turns tasks into a template. Day 0 is the first day the work was planned for: the earliest start date, or the day the
 * tasks were made when that comes before every due date.
 */
export function toTemplate(tasks: Task[], subsOf: (id: string) => Task[]): TemplateTask[] {
  const everything = tasks.flatMap((t) => [t, ...subsOf(t.id)]);
  const start = earliest(everything.map((t) => t.startDate)) ?? earliest(everything.map((t) => toDay(t.createdAt)));
  const zero = earliest([start ?? null, ...everything.map((t) => t.dueDate)]);
  const inDays = (d: Day | null) => (d && zero ? Math.min(3650, Math.max(0, daysBetween(zero, d))) : null);
  return tasks.slice(0, MAX_TASKS).map((t) => ({
    title: t.title, description: t.description, priority: t.priority, tags: t.tags, estimateMinutes: t.estimateMinutes,
    checklist: t.checklist.map((c) => c.text), dueInDays: inDays(t.dueDate), subtasks: subsOf(t.id).map((s) => ({ title: s.title, dueInDays: inDays(s.dueDate) })),
  }));
}
const n = (x: number, one: string) => `${x} ${one}${x === 1 ? "" : "s"}`;
/** "6 tasks, 9 subtasks, 14 days" */
export function sizeOf(t: Pick<Template, "kind" | "tasks">): string {
  const subs = t.tasks.reduce((s, x) => s + x.subtasks.length, 0);
  const checks = t.tasks.reduce((s, x) => s + x.checklist.length, 0);
  const last = Math.max(0, ...t.tasks.flatMap((x) => [x.dueInDays ?? 0, ...x.subtasks.map((s) => s.dueInDays ?? 0)]));
  return [t.kind === "list" && n(t.tasks.length, "task"), subs && n(subs, "subtask"), checks && n(checks, "checklist item"), last && `runs ${n(last, "day")}`].filter(Boolean).join(", ") || "One task";
}
export const dueLabel = (d: number | null) => (d === null ? "" : d === 0 ? "same day" : `day ${d}`);
/** Ignores documents that were damaged, so one can't stop the dialog. */
export const readable = (t: Template) => typeof t.name === "string" && Array.isArray(t.tasks) && t.tasks.length > 0 && t.tasks.every((x) => x && typeof x.title === "string" && Array.isArray(x.checklist) && Array.isArray(x.subtasks) && Array.isArray(x.tags));
