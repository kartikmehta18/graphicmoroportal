import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireUser } from "@/components/shell/require-user";
import { Spinner } from "@/components/ui/controls";
import { JoinScreen } from "./join-screen";

export const metadata: Metadata = { title: "Join a workspace" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function JoinPage() {
  return <Suspense fallback={<Spinner />}><RequireUser><JoinScreen /></RequireUser></Suspense>;
}
