"use client";
import { useSyncExternalStore } from "react";
import { set } from "date-fns";
import { BellRing, CircleCheck, Clock, Lightbulb, PencilLine, TriangleAlert, type LucideIcon } from "lucide-react";
import { PLATFORMS, POST_STATUSES } from "@/lib/constants";
import { fromDay, toDay } from "@/lib/dates";
import type { PostInput } from "@/lib/data/posts";
import type { Day, Platform, Post, PostStatus } from "@/lib/types";

const STEP = 15_000;
const tick = (run: () => void) => { const t = setInterval(run, STEP); return () => clearInterval(t); };
const readClock = () => Math.floor(Date.now() / STEP) * STEP;
/** Current time to the nearest 15 seconds, kept ticking. */
export const useNow = () => useSyncExternalStore(tick, readClock, readClock);

export const platformLabel = (id: Platform) => PLATFORMS.find((p) => p.id === id)?.label ?? id;
export const isTeamOnly = (p: Pick<Post, "platforms">) => p.platforms.length === 1 && p.platforms[0] === "team";
export const outside = (platforms: Platform[]) => platforms.filter((p) => p !== "team");
export const joinNames = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/**
 * What a person needs to know about a post right now. "ready" waits for somebody to post it, "sending" waits for the
 * server job, "stuck" is a team post that job gave up on: it sets remindedAt, or skips posts over a week late.
 */
export type PostState = PostStatus | "ready" | "sending" | "stuck";
export function postState(p: Post, now: number): PostState {
  if (p.status !== "scheduled" || !p.scheduledAt || p.scheduledAt > now) return p.status;
  if (!isTeamOnly(p)) return "ready";
  return (p.remindedAt ?? 0) >= p.scheduledAt || now - p.scheduledAt > 7 * 86_400_000 ? "stuck" : "sending";
}
export const needsHand = (s: PostState) => s === "ready" || s === "stuck";
const statusOf = (id: PostStatus) => POST_STATUSES.find((s) => s.id === id)!;
export const STATE: Record<PostState, { label: string; color: string; icon: LucideIcon }> = {
  idea: { ...statusOf("idea"), icon: Lightbulb },
  draft: { ...statusOf("draft"), icon: PencilLine },
  scheduled: { ...statusOf("scheduled"), icon: Clock },
  published: { ...statusOf("published"), icon: CircleCheck },
  ready: { label: "Ready to post", color: "var(--danger)", icon: BellRing },
  stuck: { label: "Not published", color: "var(--danger)", icon: TriangleAlert },
  sending: { label: "Going out", color: statusOf("scheduled").color, icon: Clock },
};

/** Where a post sits on the calendar. */
export const postTime = (p: Post) => (p.status === "published" ? (p.publishedAt ?? p.scheduledAt) : p.scheduledAt);
export const byTime = (a: Post, b: Post) => (postTime(a) ?? Infinity) - (postTime(b) ?? Infinity) || b.createdAt - a.createdAt;

export function onDay(day: Day, keepTimeOf: number | null, now: number): number {
  const d = fromDay(day);
  if (keepTimeOf !== null) { const t = new Date(keepTimeOf); return set(d, { hours: t.getHours(), minutes: t.getMinutes() }).getTime(); }
  const nine = set(d, { hours: 9 }).getTime();
  // Nine o'clock has gone today, so take the next full hour.
  return day === toDay(now) && nine <= now ? Math.floor(now / 3_600_000 + 1) * 3_600_000 : nine;
}

export type PostErrors = Partial<Record<"title" | "platforms" | "channelId" | "scheduledAt" | "mediaUrl", string>>;
const isWebLink = (s: string) => { try { return ["http:", "https:"].includes(new URL(s).protocol); } catch { return false; } };
/** `goal`: just saving, putting it on the schedule, or publishing it. */
export function checkPost(p: PostInput, goal: "save" | "schedule" | "publish", now: number): PostErrors {
  const e: PostErrors = {};
  if (!p.title.trim()) e.title = "Give the post a title.";
  if (p.mediaUrl && !isWebLink(p.mediaUrl)) e.mediaUrl = "Use a full link that starts with http:// or https://.";
  if (goal === "save") return e;
  if (!p.platforms.length) e.platforms = "Pick at least one place to post.";
  if (p.platforms.includes("team") && !p.channelId) e.channelId = "Pick the channel this goes to.";
  if (goal === "schedule") {
    if (!p.scheduledAt) e.scheduledAt = "Pick a date and time.";
    else if (p.scheduledAt <= now) e.scheduledAt = "That time has passed. Pick a later one.";
  }
  return e;
}

/** X counts every link as 23 and emoji or CJK characters as 2. */
function xLength(text: string) {
  const bare = text.replace(/https?:\/\/\S+/g, "x".repeat(23));
  let n = 0;
  for (const { segment } of new Intl.Segmenter().segment(bare)) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(segment)) { n += 2; continue; }
    for (const ch of segment) {
      const c = ch.codePointAt(0)!;
      n += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
    }
  }
  return n;
}
const LIMITS: { id: Platform; max: number; count: (p: PostInput) => number }[] = [
  { id: "x", max: 280, count: (p) => xLength(p.body) },
  { id: "instagram", max: 2200, count: (p) => p.body.length },
  { id: "linkedin", max: 3000, count: (p) => p.body.length },
  // Chat messages stop at 10,000 characters, title and link included.
  { id: "team", max: 10_000, count: (p) => p.title.trim().length + 4 + (p.body ? p.body.length + 2 : 0) + (p.mediaUrl ? p.mediaUrl.length + 2 : 0) },
];
export const lengths = (p: PostInput) => LIMITS.filter((l) => p.platforms.includes(l.id)).map((l) => ({ id: l.id, label: platformLabel(l.id), max: l.max, used: l.count(p) }));

export function timezoneLabel(at: number) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const offset = new Intl.DateTimeFormat("en", { timeZoneName: "shortOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value;
  return offset ? `${zone.replaceAll("_", " ")}, ${offset}` : zone;
}
