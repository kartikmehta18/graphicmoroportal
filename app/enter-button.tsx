"use client";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";

export function EnterButton() {
  const { user } = useAuth();
  return (
    <Link href={user ? "/start" : "/login"} className="inline-flex h-12 items-center rounded-xl bg-brand px-6 text-base font-semibold text-on-brand hover:bg-brand-hover">
      {user ? "Open your workspace" : "Get started with Google"}
    </Link>
  );
}
