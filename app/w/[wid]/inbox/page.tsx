import type { Metadata } from "next";
import { InboxPage } from "@/features/inbox/inbox-page";

export const metadata: Metadata = { title: "Inbox" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <InboxPage />;
}
