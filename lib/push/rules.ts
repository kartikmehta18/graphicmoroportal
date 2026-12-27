import { DEFAULT_PREFS, type NotificationKind, type QuietHours, type UserPrefs } from "../types";

/** Older profiles lack the newer keys, and people can write anything into their own profile. */
export const readPrefs = (saved: unknown): UserPrefs => ({ ...DEFAULT_PREFS, ...(saved && typeof saved === "object" ? saved : {}) });

const minutes = (t: unknown) => {
  const m = typeof t === "string" ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
function clock(now: number, timeZone: string): number {
  const read = (tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  let t: string;
  try { t = read(timeZone); } catch { t = read("UTC"); }
  return minutes(t) ?? 0;
}
/** From is included, to is not. "22:00 to 07:00" runs across midnight. */
export function isQuiet(q: QuietHours | null | undefined, now: number): boolean {
  const from = minutes(q?.from), to = minutes(q?.to);
  if (!q || from === null || to === null || from === to) return false;
  const t = clock(now, q.timezone);
  return from < to ? t >= from && t < to : t >= from || t < to;
}

const SWITCH: Partial<Record<string, "pushAssigned" | "pushMentions" | "pushComments" | "pushUpdates" | "pushPosts" | "pushDue" | "pushReminder">> = {
  assigned: "pushAssigned", mention: "pushMentions", comment: "pushComments", update: "pushUpdates", post: "pushPosts", due: "pushDue", reminder: "pushReminder",
};
/** Whether this person wants a push for an inbox item. Quiet hours are checked apart. */
export function wantsItem(prefs: UserPrefs, n: { kind: NotificationKind; href: string }): boolean {
  if (n.href.startsWith("chat/") && (n.kind === "chat" || n.kind === "mention") && prefs.pushChat === "off") return false;
  const key = SWITCH[n.kind];
  return key ? prefs[key] !== false : true;
}
/** Whether this person wants a push for a chat message that has no inbox item for them. */
export const wantsChat = (prefs: UserPrefs, dm: boolean) => prefs.pushChat === "all" || (dm && prefs.pushChat !== "off");
