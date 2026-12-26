import type { Metadata } from "next";
import { PlannerPage } from "@/features/planner/planner-page";

export const metadata: Metadata = { title: "Post planner" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <PlannerPage />;
}
