import { z } from "zod";
import { adminDb, caller } from "@/lib/server/admin";
import { readBody, respond } from "@/lib/server/http";
import { limit } from "@/lib/server/limits";
import { registerDevice } from "@/lib/server/push";

const Body = z.strictObject({
  deviceId: z.string().regex(/^[\w-]{8,64}$/), token: z.string().regex(/^[\w:.-]{10,2000}$/), label: z.string().trim().min(1).max(80),
  again: z.boolean().optional(),
});

/** Remembers this browser as one that receives the caller's notifications. */
export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const body = await readBody(req, Body);
  await limit(`push-register:${me.uid}`, 60, 3_600_000, "Notifications were turned on and off many times. Try again in an hour.");
  return { ok: true, result: await registerDevice(adminDb(), me.uid, body) };
});
