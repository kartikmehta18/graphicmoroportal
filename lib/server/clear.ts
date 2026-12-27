import { Timestamp, type DocumentReference, type Firestore, type Query, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import type { ClearCounts, ClearKind } from "../clear-kinds";
import { dayStart, shiftDay } from "../dates";
import type { Day, Space, Task } from "../types";
import { openTasks } from "./digest";

/** Both days are included. No `from` means everything up to `to`. */
export interface ClearRange { from: Day | null; to: Day; timezone: string }
type Snap = QueryDocumentSnapshot;
/** `keep` leaves out documents the query can't tell apart. */
interface Source { query: Query; keep?: (d: Snap) => boolean }

const PAGE = 300;
/** Each task takes several requests: its subtasks, and the comments and history of all of them. */
const TASK_PAGE = 40;

async function sources(ws: DocumentReference, kind: ClearKind, { from, to, timezone }: ClearRange): Promise<Source[]> {
  const start = from ? dayStart(from, timezone) : 0;
  const end = dayStart(shiftDay(to, 1), timezone);
  const byNumber = (q: Query, field: string, ...more: string[]) => q.where(field, ">=", start).where(field, "<", end).orderBy(field).select(field, ...more);
  const byMoment = (q: Query, field: string, ...more: string[]) => q.where(field, ">=", Timestamp.fromMillis(start)).where(field, "<", Timestamp.fromMillis(end)).orderBy(field).select(field, ...more);
  const byDay = (q: Query, ...more: string[]) => q.where("day", ">=", from ?? "").where("day", "<=", to).orderBy("day").select("day", ...more);
  const col = (name: string) => ws.collection(name);
  switch (kind) {
    // Subtasks are never picked on their own: they stay or go with their task.
    case "finished": return [{ query: byNumber(col("tasks"), "completedAt", "parentId"), keep: (d) => !d.get("parentId") }];
    case "unfinished": {
      const spaces = (await col("spaces").get()).docs.map((d) => ({ ...d.data(), id: d.id }) as Space);
      return [{
        query: byMoment(col("tasks"), "createdAt", "parentId", "completedAt", "spaceId", "statusId"),
        keep: (d) => !d.get("parentId") && openTasks([d.data() as Task], spaces).length > 0,
      }];
    }
    case "messages": return (await col("channels").select().get()).docs.map((c) => ({ query: byMoment(c.ref.collection("messages"), "createdAt", "replyCount", "lastReplyAt") }));
    case "updates": return [{ query: byDay(col("updates")) }];
    case "published": return [
      { query: byNumber(col("posts"), "publishedAt", "status"), keep: (d) => d.get("status") === "published" },
      { query: byNumber(col("posts"), "scheduledAt", "status", "publishedAt"), keep: (d) => d.get("status") === "published" && !d.get("publishedAt") },
    ];
    case "unpublished": return [
      { query: byNumber(col("posts"), "scheduledAt", "status"), keep: (d) => d.get("status") !== "published" },
      { query: byMoment(col("posts"), "createdAt", "status", "scheduledAt"), keep: (d) => d.get("status") !== "published" && !d.get("scheduledAt") },
    ];
    case "time": return [{ query: byDay(col("timeEntries"), "endedAt"), keep: (d) => d.get("endedAt") != null }];
    case "notifications": return [{ query: byMoment(col("notifications"), "createdAt") }];
  }
}

async function* pages({ query, keep }: Source, size: number) {
  let last: Snap | undefined;
  for (;;) {
    const { docs } = await (last ? query.startAfter(last) : query).limit(size).get();
    const found = keep ? docs.filter(keep) : docs;
    if (found.length) yield found;
    if (docs.length < size) return;
    last = docs.at(-1);
  }
}

async function count(s: Source): Promise<number> {
  if (!s.keep) return (await s.query.count().get()).data().count;
  let n = 0;
  for await (const found of pages(s, 1000)) n += found.length;
  return n;
}
export async function countOld(ws: DocumentReference, kinds: ClearKind[], range: ClearRange): Promise<ClearCounts> {
  return Object.fromEntries(await Promise.all(kinds.map(async (k) =>
    [k, (await Promise.all((await sources(ws, k, range)).map(count))).reduce((a, b) => a + b, 0)] as const)));
}

const chunks = <T>(all: T[], size: number) => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size));
async function remove(db: Firestore, refs: DocumentReference[]) {
  for (const part of chunks(refs, 400)) {
    const b = db.batch();
    part.forEach((r) => b.delete(r));
    await b.commit();
  }
}
const inTurns = async <T>(all: T[], size: number, work: (t: T) => Promise<unknown>) => { for (const part of chunks(all, size)) await Promise.all(part.map(work)); };

/** What hangs under a document goes first. Interrupted halfway, the document is still there to be found again. */
async function removeWithParts(db: Firestore, ws: DocumentReference, kind: ClearKind, docs: Snap[]) {
  const refs = docs.map((d) => d.ref);
  if (kind === "messages") {
    await inTurns(docs.filter((d) => d.get("replyCount") || d.get("lastReplyAt")), 20, (d) => db.recursiveDelete(d.ref.collection("replies")));
  } else if (kind === "finished" || kind === "unfinished") {
    const subs = (await Promise.all(chunks(refs.map((r) => r.id), 30).map((ids) => ws.collection("tasks").where("parentId", "in", ids).select().get()))).flatMap((s) => s.docs.map((d) => d.ref));
    await inTurns([...subs, ...refs], 20, (r) => Promise.all([db.recursiveDelete(r.collection("comments")), db.recursiveDelete(r.collection("activity"))]));
    await remove(db, subs);
  }
  await remove(db, refs);
}

/**
 * Deletes for about `budgetMs`, then reports how far it got. The page asks again until `done`, so a big clean-up
 * never runs into the time limit of a server, and one that was interrupted can simply be started again.
 */
export async function clearOld(ws: DocumentReference, kinds: ClearKind[], range: ClearRange, budgetMs = 8000): Promise<{ deleted: ClearCounts; done: boolean }> {
  const stopAt = Date.now() + budgetMs;
  const deleted: ClearCounts = {};
  for (const kind of kinds) {
    for (const source of await sources(ws, kind, range)) {
      for await (const docs of pages(source, kind.endsWith("finished") ? TASK_PAGE : PAGE)) {
        await removeWithParts(ws.firestore, ws, kind, docs);
        deleted[kind] = (deleted[kind] ?? 0) + docs.length;
        if (Date.now() >= stopAt) return { deleted, done: false };
      }
    }
  }
  return { deleted, done: true };
}
