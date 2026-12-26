import { format, getDaysInMonth } from "date-fns";
import { daysBetween, fromDay, shiftDay, toDay } from "./dates";
import type { Day, Recurrence, Status, Task } from "./types";

/** Monday first, as in the date picker. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MAX_EVERY = 99;
const WORK_WEEK = [1, 2, 3, 4, 5];

const weekday = (d: Day) => fromDay(d).getDay();
/** Weeks since a Monday, so Monday to Sunday share a number. */
const weekOf = (d: Day) => Math.floor(daysBetween("1970-01-05", d) / 7);
const later = (a: Day, b: Day) => (a > b ? a : b);

/** Makes sense of whatever is stored: a damaged value counts as "does not repeat". */
export function cleanRepeat(r: Recurrence | null | undefined): Recurrence | null {
  if (!r || typeof r !== "object" || !["day", "week", "month"].includes(r.unit)) return null;
  const monthDay = Number.isInteger(r.monthDay) && r.monthDay! >= 1 && r.monthDay! <= 31 ? { monthDay: r.monthDay } : {};
  return {
    every: Math.min(MAX_EVERY, Math.max(1, Math.trunc(Number(r.every)) || 1)), unit: r.unit,
    weekdays: r.unit === "week" && Array.isArray(r.weekdays) ? WEEKDAYS.filter((d) => r.weekdays.includes(d)) : [],
    from: r.from === "completion" ? "completion" : "schedule", until: r.until || null, ...monthDay,
  };
}

/** The day of the month a monthly task aims for. A due date moved by hand wins over the remembered day. */
export function monthAnchor(base: Day, monthDay?: number): number {
  const d = fromDay(base);
  return monthDay && Math.min(monthDay, getDaysInMonth(d)) === d.getDate() ? monthDay : d.getDate();
}
function shiftMonths(base: Day, months: number, day: number): Day {
  const d = fromDay(base);
  const first = new Date(d.getFullYear(), d.getMonth() + months, 1);
  return toDay(new Date(first.getFullYear(), first.getMonth(), Math.min(day, getDaysInMonth(first))));
}

/** When the next one is due if this one is finished `today`: always after today, or null once the repeat has ended. */
export function nextDay(base: Day, raw: Recurrence, today: Day): Day | null {
  const r = cleanRepeat(raw);
  if (!r) return null;
  const anchor = r.from === "completion" ? today : base;
  const after = later(anchor, today);
  let next: Day;
  if (r.unit === "day") {
    next = shiftDay(anchor, (Math.floor(daysBetween(anchor, after) / r.every) + 1) * r.every);
  } else if (r.unit === "week") {
    const days = r.weekdays.length ? r.weekdays : [weekday(anchor)];
    next = shiftDay(after, 1);
    while (!days.includes(weekday(next)) || (weekOf(next) - weekOf(anchor)) % r.every) next = shiftDay(next, 1);
  } else {
    const day = r.from === "completion" ? fromDay(anchor).getDate() : monthAnchor(anchor, r.monthDay);
    const [a, b] = [fromDay(anchor), fromDay(after)];
    const between = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
    let steps = Math.max(1, Math.floor(between / r.every));
    next = shiftMonths(anchor, steps * r.every, day);
    while (next <= after) next = shiftMonths(anchor, ++steps * r.every, day);
  }
  return r.until && next > r.until ? null : next;
}

const baseDay = (t: Pick<Task, "dueDate" | "startDate">, today: Day) => t.dueDate ?? t.startDate ?? today;
/** What the next one is due on for a task as it is now. */
export const nextFor = (t: Pick<Task, "dueDate" | "startDate" | "recurrence">, today: Day) =>
  t.recurrence ? nextDay(baseDay(t, today), t.recurrence, today) : null;

/** One id per position in the chain, so the same task can never be made twice. "abc", "abc-r1", "abc-r2". */
export function nextId(id: string): string {
  const m = /^(.*)-r(\d+)$/.exec(id);
  return m ? `${m[1]}-r${Number(m[2]) + 1}` : `${id}-r1`;
}
export const firstStatus = (all: Status[]) => all.find((s) => s.kind === "open") ?? all[0];

/** Fields of a copy that starts over: nothing ticked, nothing commented, dates moved by `shift` days. */
export function startOver<T extends Pick<Task, "startDate" | "dueDate" | "checklist">>(t: T, statusId: string, shift: number) {
  return {
    ...t, statusId, completedAt: null, commentCount: 0, blockedBy: [], recurrence: null as Recurrence | null,
    startDate: t.startDate ? shiftDay(t.startDate, shift) : null, dueDate: t.dueDate ? shiftDay(t.dueDate, shift) : null,
    checklist: (t.checklist ?? []).map((c) => ({ ...c, done: false })),
  };
}
/** The next task after finishing `t`, or null when it does not repeat (any more). `day` is when it is due. */
export function planNext<T extends Pick<Task, "startDate" | "dueDate" | "checklist" | "recurrence">>(t: T, statuses: Status[], today: Day) {
  const r = cleanRepeat(t.recurrence);
  const day = r && nextFor({ ...t, recurrence: r }, today);
  const first = firstStatus(statuses);
  if (!r || !day || !first) return null;
  const base = baseDay(t, today);
  const shift = daysBetween(base, day);
  const recurrence: Recurrence = r.unit === "month" && r.from === "schedule" ? { ...r, monthDay: monthAnchor(base, r.monthDay) } : r;
  const next = startOver(t, first.id, shift);
  return { day, shift, statusId: first.id, data: { ...next, recurrence, dueDate: t.dueDate || !t.startDate ? day : null } };
}

const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
/** "Every 2 weeks on Mon and Thu, until 3 Mar 2027" */
export function describeRepeat(raw: Recurrence): string {
  const r = cleanRepeat(raw);
  if (!r) return "Does not repeat";
  const work = r.unit === "week" && r.weekdays.length === 5 && WORK_WEEK.every((d) => r.weekdays.includes(d));
  const unit = r.every === 1 ? `Every ${r.unit}` : `Every ${r.every} ${r.unit}s`;
  const what = work && r.every === 1 ? "Every weekday" : work ? `${unit} on weekdays` : r.weekdays.length ? `${unit} on ${list(r.weekdays.map((d) => WEEKDAY_NAMES[d].slice(0, 3)))}` : unit;
  return `${what}${r.from === "completion" ? ", counted from when it is finished" : ""}${r.until ? `, until ${format(fromDay(r.until), "d MMM yyyy")}` : ""}`;
}
