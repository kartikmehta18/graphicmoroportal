import type { Metadata } from "next";
import { WhiteboardsPage } from "@/features/whiteboards/whiteboards-page";

export const metadata: Metadata = { title: "Whiteboards" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <WhiteboardsPage />;
}
