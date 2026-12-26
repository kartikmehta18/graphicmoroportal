import type { Metadata } from "next";
import { ChatPage } from "@/features/chat/chat-page";

export const metadata: Metadata = { title: "Chat" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <ChatPage />;
}
