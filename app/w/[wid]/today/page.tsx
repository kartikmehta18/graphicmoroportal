import type { Metadata } from "next";
import { TodayPage } from "@/features/tasks/today-page";

export const metadata: Metadata = { title: "Today" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <TodayPage />;
}
