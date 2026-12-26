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
