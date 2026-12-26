import type { Metadata } from "next";
import { SettingsPage } from "@/features/settings/settings-page";

export const metadata: Metadata = { title: "Settings" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <SettingsPage />;
}
