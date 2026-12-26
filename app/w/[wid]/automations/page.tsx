import type { Metadata } from "next";
import { AutomationsPage } from "@/features/automations/automations-page";

export const metadata: Metadata = { title: "Automations" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <AutomationsPage />;
}
