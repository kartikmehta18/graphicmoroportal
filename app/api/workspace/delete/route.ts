import { z } from "zod";
import { adminDb, caller } from "@/lib/server/admin";
import { ApiError } from "@/lib/server/errors";
import { readBody, respond } from "@/lib/server/http";
import type { Workspace } from "@/lib/types";

export const maxDuration = 60;
const Body = z.strictObject({ workspaceId: z.string().regex(/^[\w-]{1,64}$/), confirmName: z.string().max(200) });

/** The workspace document goes last, so an interrupted deletion can be started again by its owner. */
export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const { workspaceId, confirmName } = await readBody(req, Body);
  const db = adminDb();
  const ref = db.doc(`workspaces/${workspaceId}`);
  const ws = (await ref.get()).data() as Workspace | undefined;
  if (!ws || ws.ownerId !== me.uid) throw new ApiError(403, "Only the owner can delete this workspace.");
  if (confirmName.trim() !== ws.name.trim()) throw new ApiError(400, "The name does not match. Type the workspace name exactly.");
  // Everyone else loses access first. Otherwise something they save meanwhile would stay behind.
  await ref.update({ memberIds: [me.uid], roles: { [me.uid]: "owner" }, digestEnabled: false });
  for (const col of await ref.listCollections()) await db.recursiveDelete(col);
  await db.recursiveDelete(ref);
  const visitors = await db.collection("users").where("lastWorkspaceId", "==", workspaceId).get();
  await Promise.all(visitors.docs.map((d) => d.ref.update({ lastWorkspaceId: null })));
  return { ok: true };
});
