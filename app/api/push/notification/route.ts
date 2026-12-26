import { z } from "zod";
import { adminDb, caller } from "@/lib/server/admin";
import { ApiError } from "@/lib/server/errors";
import { readBody, respond } from "@/lib/server/http";
import { limit } from "@/lib/server/limits";
import { pushNotifications } from "@/lib/server/push";

const Id = z.string().regex(/^[\w-]{1,128}$/);
/** Several ids at once, so something that concerns the whole team takes one request. */
const Body = z.union([
  z.strictObject({ workspaceId: Id, notificationId: Id }),
  z.strictObject({ workspaceId: Id, notificationIds: z.array(Id).min(1).max(50) }),
]);

export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const body = await readBody(req, Body);
  const ids = "notificationIds" in body ? [...new Set(body.notificationIds)] : [body.notificationId];
  await limit(`push:${me.uid}`, 300, 3_600_000, "Many notifications were sent in the last hour. Teammates still see this in their inbox.");
  const results = await pushNotifications(adminDb(), body.workspaceId, ids, { actorId: me.uid });
  if (results.every((r) => r === "not-found")) throw new ApiError(404, "This notification does not exist.");
  return { ok: true, sent: results.filter((r) => r === "sent").length, results };
});
