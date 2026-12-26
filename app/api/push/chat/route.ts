import { z } from "zod";
import { adminDb, caller } from "@/lib/server/admin";
import { readBody, respond } from "@/lib/server/http";
import { limit } from "@/lib/server/limits";
import { pushChatMessage } from "@/lib/server/push";

const Id = z.string().regex(/^[\w-]{1,128}$/);
const Body = z.strictObject({ workspaceId: Id, channelId: Id, messageId: Id, replyId: Id.optional() });

export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const body = await readBody(req, Body);
  await limit(`push-chat:${me.uid}`, 600, 3_600_000, "Many messages were sent in the last hour. They are in the chat, but nobody is notified for now.");
  const result = await pushChatMessage(adminDb(), me.uid, body);
  return { ok: true, sent: result === "sent", result };
});
