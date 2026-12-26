"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, collectionGroup, query, where } from "firebase/firestore";
import { ArrowRight } from "lucide-react";
import { AuthFrame } from "@/components/shell/auth-frame";
import { Button, ErrorNote, Field, Input, Spinner } from "@/components/ui/controls";
import { Avatar } from "@/components/ui/avatar";
import { signOut, useAuth } from "@/lib/auth-context";
import { acceptInvite, createWorkspace, declineInvite } from "@/lib/data/workspaces";
import { db } from "@/lib/firebase";
import { useLiveQuery } from "@/lib/live";
import type { Invite, Workspace } from "@/lib/types";

export function StartScreen() {
  const { user, profile } = useAuth();
  const router = useRouter();
  const choosing = useSearchParams().has("choose");
  const uid = user!.uid;
  const email = (user!.email ?? "").toLowerCase();
  const spaces = useLiveQuery<Workspace>(`mine/${uid}`, () => query(collection(db, "workspaces"), where("memberIds", "array-contains", uid)));
  const invites = useLiveQuery<Invite>(`invites/${email}`, () => query(collectionGroup(db, "invites"), where("email", "==", email)));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready = !spaces.loading && !invites.loading && !!profile;
  const auto = ready && !choosing && !busy && !invites.data.length && spaces.data.length
    ? (spaces.data.find((w) => w.id === profile.lastWorkspaceId) ?? spaces.data[0]).id : null;
  useEffect(() => { if (auto) router.replace(`/w/${auto}/today`); }, [auto, router]);
  if (!ready || auto) return <div className="flex min-h-full items-center justify-center"><Spinner label="Opening your workspace" /></div>;

  const run = async (key: string, work: () => Promise<string | void>) => {
    setBusy(key);
    setError(null);
    try {
      const wid = await work();
      if (wid) router.push(`/w/${wid}/today`);
      else setBusy(null);
    } catch (e) { console.error(e); setError("That did not work. Check your connection and try again."); setBusy(null); }
  };
  const first = user!.displayName?.split(" ")[0];
  return (
    <AuthFrame title={spaces.data.length ? "Your workspaces" : `Welcome${first ? `, ${first}` : ""}.`} intro={spaces.data.length ? undefined : "A workspace holds your team’s tasks, chat, updates and posts."}>
      {error && <ErrorNote>{error}</ErrorNote>}
      {spaces.error && <ErrorNote>Your workspaces could not be loaded. If this is a new project, publish the Firestore rules first (see the README).</ErrorNote>}
      {invites.data.map((i) => (
        <div key={i.workspaceId} className="rounded-xl bg-sun-soft p-4">
          <p><b>{i.invitedByName}</b> invited you to join <b>{i.workspaceName}</b>.</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="primary" busy={busy === i.workspaceId} onClick={() => run(i.workspaceId, async () => { await acceptInvite(i); return i.workspaceId; })}>Join workspace</Button>
            <Button size="sm" variant="ghost" onClick={() => run("decline", () => declineInvite(i.workspaceId))}>Decline</Button>
          </div>
        </div>
      ))}
      {spaces.data.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {spaces.data.map((w) => (
            <li key={w.id}>
              <Link href={`/w/${w.id}/today`} className="flex items-center gap-3 px-4 py-3 hover:bg-sunken">
                <span className="flex size-8 items-center justify-center rounded-lg font-semibold text-white" style={{ background: w.color }} aria-hidden>{w.name[0]?.toUpperCase()}</span>
                <span className="flex-1 truncate font-medium">{w.name}</span><span className="text-xs text-ink-3">{w.memberIds.length} {w.memberIds.length === 1 ? "person" : "people"}</span><ArrowRight className="size-4 text-ink-3" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run("create", () => createWorkspace(name)); }}>
        <Field label={spaces.data.length ? "Create another workspace" : "Workspace name"} hint="Usually your company or team name. You can change it later.">
          {(p) => <Input {...p} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Northwind Studio" />}
        </Field>
        <Button type="submit" variant="primary" busy={busy === "create"} disabled={!name.trim()}>Create workspace</Button>
      </form>
      <div className="flex items-center gap-3 text-sm text-ink-3"><Avatar person={{ id: user!.uid, name: user!.displayName || email, photoURL: user!.photoURL }} size="md" /><p className="min-w-0">Signed in as {email}. <button type="button" className="tap underline underline-offset-2" onClick={() => signOut()}>Log out</button></p></div>
    </AuthFrame>
  );
}
