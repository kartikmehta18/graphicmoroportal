import { format, getISODay } from "date-fns";
import { daysBetween, fromDay, shiftDay, toDay } from "@/lib/dates";
import type { DailyUpdate, Day, Member, Task } from "@/lib/types";
import { mondayOf } from "../time/entries";

export type Period = 7 | 30 | 90;
export interface Bucket { from: Day; to: Day; label: string; long: string }

export const daysIn = (from: Day, to: Day): Day[] => Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => shiftDay(from, i));
const short = (d: Day) => format(fromDay(d), "d MMM");

/** Days for a week, calendar weeks (Monday first) for longer periods. The first and last week can be cut short. */
export function buckets(from: Day, to: Day, period: Period): Bucket[] {
  if (period === 7) return daysIn(from, to).map((d) => ({ from: d, to: d, label: format(fromDay(d), "EEE"), long: format(fromDay(d), "EEEE d MMM") }));
  const out: Bucket[] = [];
  for (let start = from; start <= to;) {
    const sunday = shiftDay(mondayOf(start), 6);
    const end = sunday < to ? sunday : to;
    const n = daysBetween(start, end) + 1;
    out.push({ from: start, to: end, label: short(start), long: `${start === end ? short(start) : `${short(start)} to ${short(end)}`}${n < 7 ? ` (${n} ${n === 1 ? "day" : "days"})` : ""}` });
    start = shiftDay(end, 1);
  }
  return out;
}
export const within = (ms: number | null, from: Day, to: Day) => { if (!ms) return false; const d = toDay(ms); return d >= from && d <= to; };

/** Running totals of created and finished tasks, one point per day. */
export function flow(tasks: Task[], isDone: (t: Task) => boolean, from: Day, to: Day) {
  const made = new Map<Day, number>();
  const done = new Map<Day, number>();
  const bump = (m: Map<Day, number>, ms: number) => { const d = toDay(ms); m.set(d, (m.get(d) ?? 0) + 1); };
  for (const t of tasks) {
    if (within(t.createdAt, from, to)) bump(made, t.createdAt);
    if (isDone(t) && within(t.completedAt, from, to)) bump(done, t.completedAt!);
  }
  let created = 0;
  let finished = 0;
  return daysIn(from, to).map((day) => {
    const c = made.get(day) ?? 0;
    const f = done.get(day) ?? 0;
    created += c;
    finished += f;
    return { day, label: short(day), created, finished, createdToday: c, finishedToday: f };
  });
}

/** Weekdays each person posted an update, out of the weekdays since they joined. Today only counts once posted. */
export function participation(members: Member[], updates: DailyUpdate[], from: Day, now: Day) {
  const posted = new Set(updates.map((u) => `${u.day}_${u.authorId}`));
  return members.map((m) => {
    const joined = m.joinedAt ? toDay(m.joinedAt) : from;
    const days = daysIn(joined > from ? joined : from, now).filter((d) => getISODay(fromDay(d)) < 6 && (d !== now || posted.has(`${d}_${m.id}`)));
    return { member: m, posted: days.filter((d) => posted.has(`${d}_${m.id}`)).length, days: days.length };
  }).sort((a, b) => b.posted / (b.days || 1) - a.posted / (a.days || 1) || a.member.name.localeCompare(b.member.name));
}

/** A clean axis: whole-number steps, at most five of them. */
export function axis(max: number): number[] {
  const top = Math.max(1, max);
  let step = 1;
  for (let i = 0; top / step > 4; i++) step = [1, 2, 5][i % 3] * 10 ** Math.floor(i / 3);
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step);
}
export const hours = (minutes: number) => Math.round((minutes / 60) * 10) / 10;
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
