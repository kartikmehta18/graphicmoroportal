import { z } from "zod";
import { adminDb, caller } from "@/lib/server/admin";
import { ApiError } from "@/lib/server/errors";
import { readBody, respond } from "@/lib/server/http";
import type { Channel, Workspace } from "@/lib/types";

export const maxDuration = 60;
const Id = z.string().regex(/^[\w-]{1,128}$/);
const Body = z.strictObject({ workspaceId: Id, channelId: Id });

/** Removes a channel with its messages and replies. The channel document goes last, so an interrupted deletion can be repeated. */
export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const { workspaceId, channelId } = await readBody(req, Body);
  const db = adminDb();
  const wsRef = db.doc(`workspaces/${workspaceId}`);
  const ref = wsRef.collection("channels").doc(channelId);
  const [ws, snap] = await db.getAll(wsRef, ref);
  const w = ws.data() as Workspace | undefined;
  if (!w?.memberIds.includes(me.uid)) throw new ApiError(403, "You are not a member of this workspace.");
  const c = snap.data() as Channel | undefined;
  // The same answer for a missing channel and a private one, so nobody can probe for private channels.
  if (!c || (c.private && !c.memberIds.includes(me.uid))) throw new ApiError(404, "This channel no longer exists.");
  if (c.type !== "channel" || !(c.createdBy === me.uid || ["owner", "admin"].includes(w.roles[me.uid]))) throw new ApiError(403, "Only the person who made this channel or an admin can delete it.");
  await db.recursiveDelete(ref.collection("messages"));
  await db.recursiveDelete(ref);
  return { ok: true };
});
