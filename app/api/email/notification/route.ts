import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb, caller, verifiedAddresses } from "@/lib/server/admin";
import { appUrl, requireEmail, sendEmail } from "@/lib/server/email";
import { ApiError } from "@/lib/server/errors";
import { readBody, respond } from "@/lib/server/http";
import { limit } from "@/lib/server/limits";
import { notificationEmail } from "@/lib/server/templates";
import { DEFAULT_PREFS, type Notification, type Workspace } from "@/lib/types";

const Id = z.string().regex(/^[\w-]{1,64}$/);
const Body = z.strictObject({ workspaceId: Id, notificationId: Id });

export const POST = (req: Request) => respond(async () => {
  const me = await caller(req);
  const { workspaceId, notificationId } = await readBody(req, Body);
  const db = adminDb();
  const wsRef = db.doc(`workspaces/${workspaceId}`);
  const ref = wsRef.collection("notifications").doc(notificationId);
  const [ws, snap] = await db.getAll(wsRef, ref);
  const w = ws.data() as Workspace | undefined;
  if (!w?.memberIds.includes(me.uid)) throw new ApiError(403, "You are not a member of this workspace.");
  const n = snap.data() as (Omit<Notification, "id"> & { emailedAt?: number }) | undefined;
  if (!n || n.actorId !== me.uid) throw new ApiError(404, "This notification does not exist.");
  const { kind, recipientId } = n;
  if (kind !== "assigned" && kind !== "mention") throw new ApiError(400, "This kind of notification is not sent by email.");
  if (recipientId === me.uid || !w.memberIds.includes(recipientId)) throw new ApiError(400, "The recipient is not a member of this workspace.");

  const [profile, member, addresses] = await Promise.all([
    db.doc(`users/${recipientId}`).get(), wsRef.collection("members").doc(me.uid).get(), verifiedAddresses([recipientId]),
  ]);
  const prefs = { ...DEFAULT_PREFS, ...profile.data()?.prefs };
  const to = addresses.get(recipientId);
  if (!to || !(kind === "assigned" ? prefs.emailAssigned : prefs.emailMentions)) return { ok: true, sent: false, reason: "turned-off" };
  if (n.emailedAt) return { ok: true, sent: false, reason: "already-sent" };
  requireEmail();
  await limit(`notify:${me.uid}`, 100, 3_600_000, "Many emails were sent in the last hour. Teammates still see this in their inbox.");

  const claimed = await db.runTransaction(async (tx) => {
    const now = await tx.get(ref);
    if (!now.exists || now.data()!.emailedAt) return false;
    tx.update(ref, { emailedAt: Date.now() });
    return true;
  });
  if (!claimed) return { ok: true, sent: false, reason: "already-sent" };
  try {
    const path = /^[\w-]+(\/[\w-]+)*(\?[\w=&-]*)?$/.test(n.href) ? n.href : "inbox";
    await sendEmail({
      to, key: `${kind}/${workspaceId}-${notificationId}`,
      ...notificationEmail(kind, {
        workspace: w.name, actor: String(member.data()?.name ?? me.name ?? "A teammate"), title: String(n.title), body: String(n.body ?? ""), url: `${appUrl()}/w/${workspaceId}/${path}`,
      }),
    });
  } catch (e) {
    await ref.update({ emailedAt: FieldValue.delete() }).catch(() => {});
    throw e;
  }
  return { ok: true, sent: true };
});
