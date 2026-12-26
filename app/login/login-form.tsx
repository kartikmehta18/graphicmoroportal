"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, ErrorNote, Input } from "@/components/ui/controls";
import { authErrorMessage, signInAsTestUser, signInWithGoogle, useAuth } from "@/lib/auth-context";
import { usingEmulators } from "@/lib/firebase";

export function LoginForm() {
  const { user } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next") ?? "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only same-site paths. "//evil.example" and "/\evil.example" would leave the site, and browsers drop tabs and line breaks first.
  const target = /^\/(?!\/)[^\\\x00-\x1f]*$/.test(next) ? next : "/start";
  useEffect(() => { if (user) router.replace(target); }, [user, router, target]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (e) { console.error(e); setError(authErrorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button className="h-11 w-full text-base" busy={busy || !!user} onClick={() => run(signInWithGoogle)}>
        {!busy && !user && (
          <svg viewBox="0 0 18 18" className="size-[18px]" aria-hidden>
            <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
            <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
            <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z" />
            <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
          </svg>
        )}
        Continue with Google
      </Button>
      {usingEmulators && (
        <form className="space-y-2 rounded-xl border border-dashed border-line-strong p-3" action={(f) => run(() => signInAsTestUser(String(f.get("name")), String(f.get("email"))))}>
          <p className="text-xs text-ink-3">Local test mode: sign in as anyone. This form does not exist on the live site.</p>
          <Input name="name" aria-label="Test name" placeholder="Name" required />
          <Input name="email" type="email" aria-label="Test email" placeholder="Email" required />
          <Button type="submit" size="sm">Sign in as test user</Button>
        </form>
      )}
    </>
  );
}
