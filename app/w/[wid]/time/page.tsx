import type { Metadata } from "next";
import { TimePage } from "@/features/time/time-page";

export const metadata: Metadata = { title: "Time" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <TimePage />;
}
