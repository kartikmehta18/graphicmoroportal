import { orderBy, query, where } from "firebase/firestore";
import { addDays, format, isSameMonth, isSameYear, startOfWeek } from "date-fns";
import { col } from "@/lib/data/core";
import { fromDay, shiftDay, toDay } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import type { Day, Task, TimeEntry } from "@/lib/types";

/** Both bounds are on `day`, so no composite index is needed and old weeks load completely. */
export const useEntries = (wid: string, from: Day, to: Day) =>
  useLiveQuery<TimeEntry>(`time/${wid}/${from}/${to}`, () => query(col(wid, "timeEntries"), where("day", ">=", from), where("day", "<=", to), orderBy("day")));

export const mondayOf = (d: Day): Day => toDay(startOfWeek(fromDay(d), { weekStartsOn: 1 }));
export const weekDays = (monday: Day): Day[] => Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
export function weekLabel(monday: Day): string {
  const a = fromDay(monday);
  const b = addDays(a, 6);
  return `${format(a, isSameMonth(a, b) ? "d" : isSameYear(a, b) ? "d MMM" : "d MMM yyyy")} – ${format(b, "d MMM yyyy")}`;
}
/** A running timer counts up to now. */
export const spent = (e: TimeEntry, now: number) => (e.endedAt === null ? Math.max(0, Math.floor((now - e.startedAt) / 60_000)) : e.minutes);
export const sum = (list: TimeEntry[], now: number) => list.reduce((n, e) => n + spent(e, now), 0);
export const taskName = (tasks: Map<string, Task>, id: string | null) => (id ? (tasks.get(id)?.title ?? "Deleted task") : "No task");
