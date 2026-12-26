import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb, caller } from "@/lib/server/admin";
import { appUrl, requireEmail, sendEmail } from "@/lib/server/email";
import { ApiError } from "@/lib/server/errors";
import { readBody, respond } from "@/lib/server/http";
import { limit } from "@/lib/server/limits";
import { inviteEmail } from "@/lib/server/templates";
import type { Workspace } from "@/lib/types";

const Body = z.strictObject({ workspaceId: z.string().regex(/^[\w-]{1,64}$/), email: z.email().max(254).refine((e) => !e.includes("/")) });
const DAY = 86_400_000;

export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const { workspaceId, email } = await readBody(req, Body);
  const to = email.toLowerCase();
  requireEmail();
  const db = adminDb();
  const wsRef = db.doc(`workspaces/${workspaceId}`);
  const inviteRef = wsRef.collection("invites").doc(to);

  const load = async (tx: FirebaseFirestore.Transaction) => {
    const [ws, invite, member] = await tx.getAll(wsRef, inviteRef, wsRef.collection("members").doc(me.uid));
    const w = ws.data() as Workspace | undefined;
    if (!w?.memberIds.includes(me.uid) || !["owner", "admin"].includes(w.roles[me.uid])) throw new ApiError(403, "Only workspace admins can send invitations.");
    if (!invite.exists) throw new ApiError(404, "This invitation no longer exists.");
    return { w, invite: invite.data()!, inviter: String(member.data()?.name ?? me.name ?? me.email) };
  };
  if ((await db.runTransaction(load)).invite.emailedAt) return { ok: true, sent: false, reason: "already-sent" };
  await limit(`invite:${me.uid}`, 40, DAY, "You have sent a lot of invitations today. Share the link instead, or try again tomorrow.");
  await limit(`invite-to:${to}`, 3, DAY, "This address already got several invitations today. Share the link instead.");

  const claimed = await db.runTransaction(async (tx) => {
    const found = await load(tx);
    if (found.invite.emailedAt) return null;
    tx.update(inviteRef, { emailedAt: Date.now() });
    return found;
  });
  if (!claimed) return { ok: true, sent: false, reason: "already-sent" };
  try {
    const made = claimed.invite.createdAt?.toMillis?.() ?? 0;
    const id = createHash("sha256").update(to).digest("hex").slice(0, 16);
    await sendEmail({
      to, key: `invite/${workspaceId}-${id}-${made}`,
      ...inviteEmail({ workspace: claimed.w.name, inviter: claimed.inviter, inviterEmail: me.email ?? "", to, url: `${appUrl()}/join/${workspaceId}` }),
    });
  } catch (e) {
    await inviteRef.update({ emailedAt: FieldValue.delete() }).catch(() => {});
    throw e;
  }
  return { ok: true, sent: true };
});
