import type { Metadata } from "next";
import { UpdatesPage } from "@/features/updates/updates-page";

export const metadata: Metadata = { title: "Daily updates" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <UpdatesPage />;
}
