import { fromDay, localTime, shiftDay } from "./dates";
import type { Day, UpdateReminder, Workspace } from "./types";

export const DEFAULT_REMINDER: Pick<UpdateReminder, "enabled" | "time" | "days"> = { enabled: false, time: "18:00", days: [1, 2, 3, 4, 5] };
/** In the order people read a week. `id` is the same as Date.getDay(). */
export const WEEK = [
  { id: 1, short: "Mon", name: "Monday" }, { id: 2, short: "Tue", name: "Tuesday" }, { id: 3, short: "Wed", name: "Wednesday" }, { id: 4, short: "Thu", name: "Thursday" },
  { id: 5, short: "Fri", name: "Friday" }, { id: 6, short: "Sat", name: "Saturday" }, { id: 0, short: "Sun", name: "Sunday" },
] as const;
export const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** "18:05" becomes "6:05 pm" */
export function clockLabel(time: string): string {
  const [h, m] = time.split(":");
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "am" : "pm"}`;
}
export function daysLabel(days: number[]): string {
  if (days.length === 7) return "every day";
  const on = WEEK.map((d) => days.includes(d.id));
  const first = on.indexOf(true), last = on.lastIndexOf(true);
  if (last - first >= 2 && on.slice(first, last + 1).every(Boolean)) return `${WEEK[first].short} to ${WEEK[last].short}`;
  return WEEK.filter((_, i) => on[i]).map((d) => d.short).join(", ");
}

type Source = Pick<Workspace, "timezone" | "updateReminder">;
const passed = (r: Pick<UpdateReminder, "time">, now: { hour: number; minute: number }) => `${String(now.hour).padStart(2, "0")}:${String(now.minute).padStart(2, "0")}` >= r.time;

/** The first day a reminder saved now can go out: a time that is already over today starts tomorrow, not at once. */
export function firstDay(time: string, timezone: string, now: number): Day {
  const t = localTime(now, timezone);
  return passed({ time }, t) ? shiftDay(t.day, 1) : t.day;
}
/** Names one reminder, so the same day can get another one only after an admin picks another time. */
export const reminderKey = (day: Day, time: string) => `${day}_${time.replace(":", "")}`;

/** The local day to remind people about now, or null. A late scheduler still sends it later that day. */
export function reminderDue(ws: Source & Pick<Workspace, "lastUpdateReminder">, now: number): Day | null {
  const r = ws.updateReminder;
  if (!r?.enabled) return null;
  const t = localTime(now, ws.timezone);
  if (t.day < r.from || !r.days.includes(fromDay(t.day).getDay()) || !passed(r, t)) return null;
  return ws.lastUpdateReminder === reminderKey(t.day, r.time) ? null : t.day;
}
/** The day of the next reminder that has not come up yet. */
export function nextReminder(ws: Source, now: number): Day | null {
  const r = ws.updateReminder;
  if (!r?.enabled || !r.days.length) return null;
  const today = firstDay(r.time, ws.timezone, now);
  let day = r.from > today ? r.from : today;
  while (!r.days.includes(fromDay(day).getDay())) day = shiftDay(day, 1);
  return day;
}
