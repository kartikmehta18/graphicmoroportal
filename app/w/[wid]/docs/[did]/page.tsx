import type { Metadata } from "next";
import { DocsPage } from "@/features/docs/docs-page";

export const metadata: Metadata = { title: "Docs" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <DocsPage />;
}
