import { shiftDay } from "../dates";
import type { DailyUpdate, Day, Space, Task, TaskList, Workspace } from "../types";
import type { Digest } from "./templates";

/** Calendar day, hour and weekday on the workspace's own clock. An unknown timezone counts as UTC. */
export function localTime(now: number, timeZone: string): { day: Day; hour: number; weekend: boolean } {
  const read = (tz: string) => Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(now).map((x) => [x.type, x.value]),
  );
  let v: Record<string, string>;
  try { v = read(timeZone); } catch { v = read("UTC"); }
  return { day: `${v.year}-${v.month}-${v.day}`, hour: Number(v.hour), weekend: v.weekday === "Sat" || v.weekday === "Sun" };
}
/** The local day whose digest should go out now, or null. A late scheduler still sends it later that day. */
export function digestDue(ws: Pick<Workspace, "digestEnabled" | "digestHour" | "timezone"> & { lastDigestDay?: Day }, now: number): Day | null {
  const { day, hour } = localTime(now, ws.timezone);
  return ws.digestEnabled && hour >= ws.digestHour && ws.lastDigestDay !== day ? day : null;
}

export interface DigestSource {
  day: Day;
  weekend: boolean;
  baseUrl: string;
  memberIds: string[];
  name: (uid: string) => string;
  tasks: Task[];
  spaces: Space[];
  lists: TaskList[];
  updates: DailyUpdate[];
}
export const openTasks = (tasks: Task[], spaces: Space[]) => {
  const done = new Set(spaces.flatMap((s) => s.statuses.filter((x) => x.kind === "done").map((x) => `${s.id}/${x.id}`)));
  return tasks.filter((t) => !t.completedAt && !done.has(`${t.spaceId}/${t.statusId}`));
};
/** What one person should hear about, or null when there is nothing worth an email. */
export function digestFor(uid: string, s: DigestSource): Digest | null {
  const mine = openTasks(s.tasks, s.spaces).filter((t) => t.assigneeIds.includes(uid) && t.dueDate && t.dueDate <= s.day)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const line = (t: Task) => ({ text: t.title, note: s.lists.find((l) => l.id === t.listId)?.name, href: `${s.baseUrl}/l/${t.listId}?task=${t.id}` });
  const blockers = s.updates
    .filter((u) => u.authorId !== uid && s.memberIds.includes(u.authorId) && u.blockers?.trim() && (u.day === s.day || u.day === shiftDay(s.day, -1)))
    .sort((a, b) => b.day.localeCompare(a.day))
    .map((u) => ({ text: `${s.name(u.authorId)}: ${u.blockers.trim()}`, note: u.day === s.day ? "today" : "yesterday" }));
  const d: Digest = {
    overdue: mine.filter((t) => t.dueDate! < s.day).map(line), dueToday: mine.filter((t) => t.dueDate === s.day).map(line), blockers,
    needsUpdate: !s.updates.some((u) => u.authorId === uid && u.day === s.day),
  };
  // A reminder on its own is fine on a working day, but not at the weekend.
  return d.overdue.length || d.dueToday.length || blockers.length || (d.needsUpdate && !s.weekend) ? d : null;
}
