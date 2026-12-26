"use client";
import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/controls";
import { useAuth } from "@/lib/auth-context";

/** Shows children only when signed in; otherwise goes to sign-in and comes back afterwards. */
export function RequireUser({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (user === null) router.replace(`/login?next=${encodeURIComponent(path + window.location.search)}`);
  }, [user, router, path]);
  return user ? children : <div className="flex min-h-full items-center justify-center"><Spinner /></div>;
}
