"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, LogOut, RotateCw, UserMinus, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button, Field, IconButton, Select, Textarea } from "@/components/ui/controls";
import { ConfirmDialog } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { col } from "@/lib/data/core";
import { cancelInvite, inviteLink, inviteMember, removeMember, setRole } from "@/lib/data/workspaces";
import { dateTimeLabel } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import type { Invite, Member, Role } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { copyLink, Section } from "./section";

const ROLE: Record<Role, string> = { owner: "Owner", admin: "Admin", member: "Member" };
type InviteRole = Invite["role"];
type PendingInvite = Invite & { emailedAt?: number };
type Outcome = { sent: string[]; unsent: { email: string; reason?: string }[]; failed: string[] };
const EMAIL = /^[^\s@/<>"]+@[^\s@/<>"]+\.[^\s@/<>"]+$/;
const MAX = 20;

export function PeopleTab() {
  const { wid, workspace, isAdmin } = useWorkspace();
  const { data: invites, loading } = useLiveQuery<PendingInvite>(`invites/${wid}`, () => col(wid, "invites"));
  const [busy, setBusy] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const invite = async (emails: string[], role: InviteRole) => {
    setBusy(emails);
    setOutcome(null);
    const out: Outcome = { sent: [], unsent: [], failed: [] };
    await Promise.all(emails.map(async (email) => {
      try {
        const r = await inviteMember(workspace, email, role);
        if (r.emailed) out.sent.push(email); else out.unsent.push({ email, reason: r.reason });
      } catch (e) { console.error(e); out.failed.push(email); }
    }));
    setBusy([]);
    setOutcome(out);
  };
  return (
    <>
      {isAdmin && (
        <Section title="Invite people" intro="They join by signing in with Google using the address you enter.">
          <InviteForm busy={busy.length > 0} onInvite={invite} />
          {outcome && <OutcomeNote outcome={outcome} wid={wid} onClose={() => setOutcome(null)} />}
        </Section>
      )}
      <MemberList />
      <Section title="Pending invitations">
        {invites.length ? (
          <ul className="divide-y divide-line">
            {[...invites].sort((a, b) => b.createdAt - a.createdAt).map((i) => <PendingRow key={i.id} invite={i} sending={busy.includes(i.email)} onResend={() => invite([i.email], i.role)} />)}
          </ul>
        ) : <p className="text-[13px] text-ink-3">{loading ? "Loading…" : isAdmin ? "Nobody is waiting to join. Invite people above and they appear here until they accept." : "Nobody is waiting to join. Ask an admin to invite someone."}</p>}
      </Section>
    </>
  );
}

function InviteForm({ busy, onInvite }: { busy: boolean; onInvite: (emails: string[], role: InviteRole) => Promise<void> }) {
  const { members } = useWorkspace();
  const [text, setText] = useState("");
  const [role, setRoleValue] = useState<InviteRole>("member");
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    const emails = [...new Set(text.toLowerCase().split(/[\s,;]+/).filter(Boolean))];
    const wrong = emails.filter((e) => !EMAIL.test(e));
    const here = emails.filter((e) => members.some((m) => m.email.toLowerCase() === e));
    if (!emails.length) return setError("Enter at least one email address.");
    if (wrong.length) return setError(`Check ${wrong.slice(0, 3).join(", ")}: ${wrong.length === 1 ? "that is not an email address" : "those are not email addresses"}.`);
    if (here.length) return setError(`${here.join(", ")} ${here.length === 1 ? "is" : "are"} already in this workspace.`);
    if (emails.length > MAX) return setError(`Invite up to ${MAX} people at a time.`);
    setError(null);
    await onInvite(emails, role);
    setText("");
  };
  return (
    <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Field label="Email addresses" hint="Separate several addresses with commas or new lines." error={error}>
        {(p) => <Textarea {...p} rows={2} className="min-h-16" value={text} placeholder="mira@example.com, tom@example.com" onChange={(e) => { setText(e.target.value); setError(null); }} />}
      </Field>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Role">{(p) => <Select {...p} className="min-w-32" value={role} onChange={(e) => setRoleValue(e.target.value as InviteRole)}><option value="member">Member</option><option value="admin">Admin</option></Select>}</Field>
        <Button type="submit" variant="primary" busy={busy}>Send invitations</Button>
      </div>
      <p className="text-[13px] text-ink-3">{role === "admin" ? "Admins can also invite and remove people, change roles and edit the workspace settings." : "Members can use everything, but can’t manage people or workspace settings."}</p>
    </form>
  );
}

function OutcomeNote({ outcome: { sent, unsent, failed }, wid, onClose }: { outcome: Outcome; wid: string; onClose: () => void }) {
  return (
    <div role="status" className="mt-4 flex items-start gap-3 rounded-lg bg-sunken px-3.5 py-3">
      <div className="min-w-0 flex-1 space-y-2 [overflow-wrap:anywhere]">
        {sent.length > 0 && <p>Invitation emailed to {sent.join(", ")}.</p>}
        {unsent.length > 0 && (
          <>
            <p><b>{unsent.map((u) => u.email).join(", ")}</b>: the invitation is saved and works, but the email could not be sent. Send {unsent.length === 1 ? "this person" : "these people"} the link yourself.</p>
            {[...new Set(unsent.map((u) => u.reason).filter(Boolean))].map((r) => <p key={r} className="text-[13px] text-ink-3">{r}</p>)}
            <Button size="sm" icon={Link2} onClick={() => copyLink(inviteLink(wid))}>Copy invitation link</Button>
          </>
        )}
        {failed.length > 0 && <p className="text-danger">Could not invite {failed.join(", ")}. Check your connection and try again.</p>}
      </div>
      <IconButton icon={X} label="Dismiss" className="-my-1 -mr-1.5" onClick={onClose} />
    </div>
  );
}

function PendingRow({ invite, sending, onResend }: { invite: PendingInvite; sending: boolean; onResend: () => void }) {
  const { wid, isAdmin } = useWorkspace();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
      <div className="min-w-0 flex-1 basis-56">
        <p className="truncate font-medium">{invite.email}</p>
        <p className="text-[13px] text-ink-3">{ROLE[invite.role]}. Invited by {invite.invitedByName}, {dateTimeLabel(invite.createdAt)}. {sending ? "Sending the email…" : invite.emailedAt ? "Email sent." : <span className="text-sun-ink">Email not sent, share the link.</span>}</p>
      </div>
      {isAdmin && (
        <div className="flex">
          <IconButton icon={Link2} label={`Copy invitation link for ${invite.email}`} onClick={() => copyLink(inviteLink(wid))} />
          <IconButton icon={RotateCw} label={`Send the email to ${invite.email} again`} disabled={sending} onClick={onResend} />
          <IconButton icon={X} label={`Cancel the invitation for ${invite.email}`} onClick={async () => { if (await attempt(cancelInvite(wid, invite.id).then(() => true))) toast(`Invitation for ${invite.email} cancelled`); }} />
        </div>
      )}
    </li>
  );
}

function MemberList() {
  const { wid, uid, workspace, members, role: myRole, isAdmin } = useWorkspace();
  const router = useRouter();
  const [removing, setRemoving] = useState<Member | null>(null);
  const roleOf = (id: string) => workspace.roles[id] ?? "member";
  const leaving = removing?.id === uid;
  const total = workspace.memberIds.length;
  return (
    <Section title={`${total} ${total === 1 ? "person" : "people"} in this workspace`}>
      {!members.length && <p className="text-[13px] text-ink-3">Loading…</p>}
      <ul className="divide-y divide-line">
        {members.map((m) => {
          const role = roleOf(m.id);
          const manage = isAdmin && role !== "owner" && m.id !== uid;
          return (
            <li key={m.id} className="flex items-center gap-3 py-2.5">
              <Avatar person={m} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{m.name}{m.id === uid && <span className="font-normal text-ink-3"> (you)</span>}</p>
                <p className="truncate text-[13px] text-ink-3">{[m.title, m.email].filter(Boolean).join(", ")}</p>
              </div>
              {manage ? (
                <div className="w-28 shrink-0"><Select aria-label={`Role of ${m.name}`} value={role} onChange={async (e) => { const next = e.target.value as InviteRole; if (await attempt(setRole(wid, m.id, next).then(() => true))) toast(`${m.name} is now ${next === "admin" ? "an admin" : "a member"}`); }}>
                  <option value="member">Member</option><option value="admin">Admin</option>
                </Select></div>
              ) : <span className="shrink-0 text-[13px] text-ink-2">{ROLE[role]}</span>}
              {manage && <IconButton icon={UserMinus} label={`Remove ${m.name}`} onClick={() => setRemoving(m)} />}
              {m.id === uid && role !== "owner" && <Button size="sm" variant="ghost" icon={LogOut} onClick={() => setRemoving(m)}>Leave</Button>}
            </li>
          );
        })}
      </ul>
      {myRole === "owner" && total > 1 && <p className="mt-2 text-[13px] text-ink-3">You own this workspace, so you can’t leave it. You can delete it under Danger zone.</p>}
      {removing && (
        <ConfirmDialog title={leaving ? `Leave ${workspace.name}?` : `Remove ${removing.name}?`} confirmLabel={leaving ? "Leave workspace" : "Remove"} onClose={() => setRemoving(null)} onConfirm={async () => {
          await removeMember(wid, removing.id);
          if (leaving) router.replace("/start?choose"); else toast(`${removing.name} was removed`);
        }}>
          {leaving ? "You lose access right away. Your tasks, messages and updates stay for the team. An admin has to invite you to come back." : "They lose access right away. Their tasks, messages and updates stay. You can invite them again later."}
        </ConfirmDialog>
      )}
    </Section>
  );
}
