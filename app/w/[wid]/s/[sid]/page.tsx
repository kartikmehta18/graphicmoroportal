import type { Metadata } from "next";
import { SpacePage } from "@/features/tasks/space-page";

export const metadata: Metadata = { title: "Space" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <SpacePage />;
}
