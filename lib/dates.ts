import { addDays, differenceInCalendarDays, format, formatDistanceToNowStrict, isSameYear, parse } from "date-fns";
import type { Day } from "./types";

export const toDay = (d: Date | number): Day => format(d, "yyyy-MM-dd");
export const fromDay = (d: Day): Date => parse(d, "yyyy-MM-dd", new Date(2000, 0, 1));
export const today = (): Day => toDay(new Date());
export const shiftDay = (d: Day, n: number): Day => toDay(addDays(fromDay(d), n));
export const daysBetween = (a: Day, b: Day): number => differenceInCalendarDays(fromDay(b), fromDay(a));

/** "Today", "Tomorrow", "Mon", "12 Jan", "12 Jan 2025" */
export function dayLabel(d: Day): string {
  const diff = daysBetween(today(), d);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  const date = fromDay(d);
  if (diff > 1 && diff < 7) return format(date, "EEE");
  return format(date, isSameYear(date, new Date()) ? "d MMM" : "d MMM yyyy");
}
export const timeLabel = (ms: number) => format(ms, "h:mm a");
export const dateTimeLabel = (ms: number) => format(ms, "d MMM, h:mm a");
export function ago(ms: number): string {
  return Date.now() - ms < 60_000 ? "just now" : `${formatDistanceToNowStrict(ms)} ago`;
}
export function minutesLabel(m: number): string {
  const h = Math.floor(m / 60);
  const r = Math.round(m % 60);
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
}

/** Calendar day, time and weekday on the workspace's own clock. An unknown timezone counts as UTC. */
export function localTime(now: number, timeZone: string): { day: Day; hour: number; minute: number; weekend: boolean } {
  const read = (tz: string) => Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(now).map((x) => [x.type, x.value]),
  );
  let v: Record<string, string>;
  try { v = read(timeZone); } catch { v = read("UTC"); }
  return { day: `${v.year}-${v.month}-${v.day}`, hour: Number(v.hour), minute: Number(v.minute), weekend: v.weekday === "Sat" || v.weekday === "Sun" };
}
/** The moment a calendar day begins on the clock of `timeZone`, also when the clocks change that night. */
export function dayStart(day: Day, timeZone: string): number {
  const utc = Date.parse(`${day}T00:00:00Z`);
  // Clocks differ from UTC by at most 14 hours, so the start is somewhere in between.
  let [before, after] = [utc - 15 * 3_600_000, utc + 15 * 3_600_000];
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (localTime(middle, timeZone).day < day) before = middle; else after = middle;
  }
  return after;
}
export const isDay = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(fromDay(v).getTime());
export const todayIn = (timeZone: string): Day => localTime(Date.now(), timeZone).day;
