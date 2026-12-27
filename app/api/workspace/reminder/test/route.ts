import { z } from "zod";
import { adminDb, caller } from "@/lib/server/admin";
import { ApiError } from "@/lib/server/errors";
import { readBody, respond } from "@/lib/server/http";
import { testReminder } from "@/lib/server/jobs";
import { limit } from "@/lib/server/limits";
import type { Workspace } from "@/lib/types";

const Body = z.strictObject({ workspaceId: z.string().regex(/^[\w-]{1,64}$/) });

/** Sends the reminder to the admin who asks, and nobody else. Says for each way whether it worked. */
export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const { workspaceId } = await readBody(req, Body);
  const db = adminDb();
  const ws = (await db.doc(`workspaces/${workspaceId}`).get()).data() as Workspace | undefined;
  if (!ws || !["owner", "admin"].includes(ws.roles[me.uid])) throw new ApiError(403, "Only admins can test the reminder.");
  await limit(`reminder-test:${me.uid}`, 10, 3_600_000, "You sent many tests. Try again in an hour.");
  return testReminder(db, { ...ws, id: workspaceId }, me.uid, Date.now());
});
