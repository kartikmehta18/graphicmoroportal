import type { Metadata } from "next";
import { DashboardsPage } from "@/features/dashboards/dashboards-page";

export const metadata: Metadata = { title: "Dashboards" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <DashboardsPage />;
}
