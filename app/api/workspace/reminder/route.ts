import { z } from "zod";
import { adminDb, caller } from "@/lib/server/admin";
import { ApiError } from "@/lib/server/errors";
import { readBody, respond } from "@/lib/server/http";
import type { UpdateReminder, Workspace } from "@/lib/types";
import { firstDay, isTime } from "@/lib/update-reminder";

const Body = z.strictObject({
  workspaceId: z.string().regex(/^[\w-]{1,64}$/),
  enabled: z.boolean(),
  time: z.string().refine(isTime),
  days: z.array(z.int().min(0).max(6)).min(1).max(7),
});

/** Saves when the whole team is reminded to post their update. The rules keep browsers from writing it, so its shape can be trusted. */
export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const { workspaceId, enabled, time, days } = await readBody(req, Body);
  const db = adminDb();
  const ref = db.doc(`workspaces/${workspaceId}`);
  return db.runTransaction(async (tx) => {
    const ws = (await tx.get(ref)).data() as Workspace | undefined;
    if (!ws || !["owner", "admin"].includes(ws.roles[me.uid])) throw new ApiError(403, "Only admins can change the reminder.");
    const updateReminder: UpdateReminder = { enabled, time, days: [...new Set(days)].sort(), from: firstDay(time, ws.timezone, Date.now()) };
    tx.update(ref, { updateReminder });
    return { ok: true };
  });
});
