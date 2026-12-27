import { z } from "zod";
import { CLEAR_KINDS, type ClearKind } from "@/lib/clear-kinds";
import { isDay, todayIn } from "@/lib/dates";
import { adminDb, caller } from "@/lib/server/admin";
import { clearOld, countOld } from "@/lib/server/clear";
import { ApiError } from "@/lib/server/errors";
import { readBody, respond } from "@/lib/server/http";
import type { Workspace } from "@/lib/types";

export const maxDuration = 60;
const Day = z.string().refine(isDay);
const Body = z.strictObject({
  workspaceId: z.string().regex(/^[\w-]{1,64}$/),
  from: Day.nullable(),
  to: Day,
  kinds: z.array(z.enum(CLEAR_KINDS.map((k) => k.id) as [ClearKind, ...ClearKind[]])).min(1).max(CLEAR_KINDS.length),
  /** "count" only looks. */
  action: z.enum(["count", "delete"]),
});

/** Counts or deletes old items by date. Owner only: this reaches everyone's items, private chats included. */
export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const { workspaceId, from, to, kinds, action } = await readBody(req, Body);
  const ref = adminDb().doc(`workspaces/${workspaceId}`);
  const ws = (await ref.get()).data() as Workspace | undefined;
  if (!ws || ws.ownerId !== me.uid) throw new ApiError(403, "Only the owner can clear data from this workspace.");
  if (from && from > to) throw new ApiError(400, "The first day has to be before the last day.");
  // Posts planned for later must never go by accident.
  if (to > todayIn(ws.timezone)) throw new ApiError(400, "Choose a last day that is not in the future.");
  // Nothing is that old. It only happens while a year is being typed.
  const range = { from: from && from >= "2000" ? from : null, to, timezone: ws.timezone };
  const wanted = [...new Set(kinds)];
  try {
    return action === "count" ? { counts: await countOld(ref, wanted, range) } : await clearOld(ref, wanted, range);
  } catch (e) {
    if ((e as { code?: number }).code === 8) throw new ApiError(503, "Firebase has reached its usage limit for today. Start again tomorrow to clear the rest.");
    throw e;
  }
});
