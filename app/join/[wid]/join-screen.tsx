"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getDoc } from "firebase/firestore";
import { AuthFrame } from "@/components/shell/auth-frame";
import { Button, ErrorNote, Spinner } from "@/components/ui/controls";
import { signOut, useAuth } from "@/lib/auth-context";
import { wsRef } from "@/lib/data/core";
import { acceptInvite, getMyInvite } from "@/lib/data/workspaces";
import type { Invite } from "@/lib/types";

export function JoinScreen() {
  const { wid } = useParams<{ wid: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [invite, setInvite] = useState<Invite | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      // Reading the workspace only succeeds for people who already belong to it.
      const member = await getDoc(wsRef(wid)).then((s) => s.exists(), () => false);
      if (!live) return;
      if (member) return router.replace(`/w/${wid}/today`);
      const found = await getMyInvite(wid).catch(() => null);
      if (live) setInvite(found);
    })();
    return () => { live = false; };
  }, [wid, router, user]);

  if (invite === undefined) return <div className="flex min-h-full items-center justify-center"><Spinner label="Checking your invitation" /></div>;
  if (!invite) {
    return (
      <AuthFrame title="No invitation for this account" intro={<>You are signed in as <b>{user!.email}</b>, and this workspace has no open invitation for that address. Sign in with the address you were invited on, or ask a workspace admin to invite this one.</>}>
        <div className="flex gap-2"><Button variant="primary" onClick={() => signOut()}>Use another account</Button><Link href="/start?choose" className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-ink-2 hover:bg-sunken">Your workspaces</Link></div>
      </AuthFrame>
    );
  }
  const join = async () => {
    setBusy(true);
    try { await acceptInvite(invite); router.replace(`/w/${wid}/today`); } catch (e) { console.error(e); setError(true); setBusy(false); }
  };
  return (
    <AuthFrame title={`Join ${invite.workspaceName}`} intro={`${invite.invitedByName} invited you to work together.`}>
      {error && <ErrorNote>Joining did not work. The invitation may have been withdrawn. Reload the page to check.</ErrorNote>}
      <Button variant="primary" className="h-11 px-6 text-base" busy={busy} onClick={join}>Join workspace</Button>
    </AuthFrame>
  );
}
