import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireUser } from "@/components/shell/require-user";
import { Spinner } from "@/components/ui/controls";
import { StartScreen } from "./start-screen";

export const metadata: Metadata = { title: "Your workspaces" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function StartPage() {
  return <Suspense fallback={<Spinner />}><RequireUser><StartScreen /></RequireUser></Suspense>;
}
