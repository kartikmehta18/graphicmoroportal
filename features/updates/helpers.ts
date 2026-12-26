"use client";
import { useSyncExternalStore } from "react";
import { format, isWeekend } from "date-fns";
import { fromDay, shiftDay, today } from "@/lib/dates";
import type { DailyUpdate, Day } from "@/lib/types";

const memory = new Map<string, string>(); // stands in when the browser blocks localStorage
const listeners = new Set<() => void>();
const read = (key: string) => {
  try { return localStorage.getItem(key); } catch { return memory.get(key) ?? null; }
};
export function writeStored(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    if (value === null) memory.delete(key);
    else memory.set(key, value);
  }
  listeners.forEach((l) => l());
}
function watchStorage(run: () => void) {
  listeners.add(run);
  window.addEventListener("storage", run);
  return () => { listeners.delete(run); window.removeEventListener("storage", run); };
}
/** A localStorage value that re-renders on change, in this tab and in others. */
export const useStored = (key: string) => useSyncExternalStore(watchStorage, () => read(key), () => null);

function everyHalfMinute(run: () => void) {
  const t = setInterval(run, 30_000);
  return () => clearInterval(t);
}
/** Today's date, which moves on at midnight without a reload. */
export const useToday = () => useSyncExternalStore(everyHalfMinute, today, today);

export const draftKey = (wid: string, uid: string, day: Day) => `gm-update-draft/${wid}/${uid}/${day}`;
export const longDay = (d: Day) => format(fromDay(d), "EEEE d MMMM");
export const shortDay = (d: Day) => format(fromDay(d), "EEE d MMM");

/** People often type "None" into the box; that is not a blocker. */
export const hasBlocker = (text: string) => !!text.trim() && !/^[-*\s]*(none|no|nope|nothing|nil|n\/?a|no blockers?|-+)[\s.!]*$/i.test(text.trim());

/** Days posted in a row up to today. Today still counts as open, and an empty weekend does not break it. */
export function streak(posted: Set<Day>, now: Day, oldest: Day): { days: number; more: boolean } {
  let days = 0;
  let d = posted.has(now) ? now : shiftDay(now, -1);
  for (; d >= oldest; d = shiftDay(d, -1)) {
    if (posted.has(d)) days++;
    else if (!isWeekend(fromDay(d))) return { days, more: false };
  }
  return { days, more: days > 0 };
}

export function updateAsMessage(u: Pick<DailyUpdate, "day" | "done" | "today" | "blockers">) {
  const part = (name: string, text: string) => (text.trim() ? `**${name}**\n\n${text.trim()}` : "");
  return [`**Update for ${longDay(u.day)}**`, part("Done", u.done), part("Today", u.today), part("Blockers", u.blockers)].filter(Boolean).join("\n\n").slice(0, 10_000);
}
