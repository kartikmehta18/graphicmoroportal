import type { Metadata } from "next";
import { ReportsPage } from "@/features/reports/reports-page";

export const metadata: Metadata = { title: "Reports" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <ReportsPage />;
}
