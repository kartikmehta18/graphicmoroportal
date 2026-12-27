import { z } from "zod";
import { adminDb, caller } from "@/lib/server/admin";
import { ApiError } from "@/lib/server/errors";
import { readBody, respond } from "@/lib/server/http";
import { runJobs } from "@/lib/server/jobs";
import type { Workspace } from "@/lib/types";

export const maxDuration = 60;
const Body = z.strictObject({ workspaceId: z.string().regex(/^[\w-]{1,64}$/) });
/** Everyone with the app open asks, so most requests stop here after one read. */
const PAUSE = 45_000;

/**
 * Sends what is due in one workspace. Open pages call this, so reminders, posts and digests also go out when
 * nothing calls /api/cron. It can only do what the scheduler would do at this moment, and nothing goes out twice.
 */
export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const { workspaceId } = await readBody(req, Body);
  const db = adminDb();
  const ref = db.doc(`workspaces/${workspaceId}`);
  const now = Date.now();
  const mine = await db.runTransaction(async (tx) => {
    const tick = ref.collection("jobRuns").doc("open-pages");
    const [ws, last] = await tx.getAll(ref, tick);
    if (!(ws.data() as Workspace | undefined)?.memberIds.includes(me.uid)) throw new ApiError(403, "You are not a member of this workspace.");
    if (now - (last.data()?.claimedAt ?? 0) < PAUSE) return false;
    tx.set(tick, { claimedAt: now });
    return true;
  });
  // Automations read every open task, which is too much for something that runs this often.
  if (mine) await runJobs(db, now, workspaceId, { automations: false });
  return { ok: true, ran: mine };
});
