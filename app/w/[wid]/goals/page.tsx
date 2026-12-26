import type { Metadata } from "next";
import { GoalsPage } from "@/features/goals/goals-page";

export const metadata: Metadata = { title: "Goals" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <GoalsPage />;
}
