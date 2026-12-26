import type { Metadata } from "next";
import { FormsPage } from "@/features/forms/forms-page";

export const metadata: Metadata = { title: "Forms" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <FormsPage />;
}
