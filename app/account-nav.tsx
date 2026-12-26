"use client";
import { useState } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { signOut, useAuth } from "@/lib/auth-context";
import { Avatar } from "@/components/ui/avatar";
import { toast } from "@/components/ui/toast";

const BUTTON = "inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-sunken disabled:opacity-60";

/** Sign in for visitors; your Google photo, your name and Log out once signed in. */
export function AccountNav() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  // The saved session is still being read: keep the space, so nothing wrong flashes by.
  if (user === undefined) return <span className="h-10" />;
  if (!user) return <Link href="/login" className={BUTTON}>Sign in</Link>;
  const name = user.displayName || user.email || "You";
  const leave = async () => {
    setBusy(true);
    try { await signOut(); } catch { toast("Could not log you out. Try again.", { tone: "error" }); }
    setBusy(false);
  };
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar person={{ id: user.uid, name, photoURL: user.photoURL }} size="md" />
      <span className="hidden min-w-0 truncate text-sm text-ink-2 sm:block">{name}</span>
      <button type="button" onClick={() => void leave()} disabled={busy} className={BUTTON}><LogOut className="size-4" aria-hidden /><span className="max-[26rem]:sr-only">Log out</span></button>
    </div>
  );
}
