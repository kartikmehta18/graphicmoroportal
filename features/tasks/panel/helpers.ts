import { format } from "date-fns";
import { fromDay } from "@/lib/dates";
import type { Day, Task } from "@/lib/types";

/** A http(s) address, or null. "example.com/a" gets https:// in front. */
export function webUrl(text: string): string | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`);
    return /^https?:$/.test(u.protocol) && (u.hostname.includes(".") || u.hostname === "localhost") ? u.href : null;
  } catch { return null; }
}
/** True when `from` cannot finish until `target` does, directly or through other tasks. */
export function waitsOn(tasks: Task[], from: string, target: string): boolean {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const queue = [from];
  while (queue.length) {
    const id = queue.pop()!;
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...(byId.get(id)?.blockedBy ?? []));
  }
  return false;
}
/** Fixed wording for the history, where "Tomorrow" would soon be wrong. */
export const exactDay = (d: Day) => format(fromDay(d), "d MMM yyyy");
export const quote = (s: string) => `“${s.length > 60 ? `${s.slice(0, 57)}…` : s}”`;
/** Ticks or unticks the checkbox on one line of Markdown. */
export const toggleLine = (text: string, line: number) =>
  text.replace(/\r/g, "").split("\n").map((l, i) => (i === line ? l.replace(/\[([ xX])\]/, (_, c) => (c === " " ? "[x]" : "[ ]")) : l)).join("\n");
