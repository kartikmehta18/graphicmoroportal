import { z } from "zod";
import { adminDb, caller } from "@/lib/server/admin";
import { readBody, respond } from "@/lib/server/http";
import { limit } from "@/lib/server/limits";
import { pushTest } from "@/lib/server/push";

const Body = z.strictObject({ deviceId: z.string().regex(/^[\w-]{8,64}$/), workspaceId: z.string().regex(/^[\w-]{1,128}$/) });

export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const { deviceId, workspaceId } = await readBody(req, Body);
  await limit(`push-test:${me.uid}`, 20, 3_600_000, "You sent many tests. Try again in an hour.");
  await pushTest(adminDb(), me.uid, deviceId, workspaceId);
  return { ok: true };
});
