import type { Metadata } from "next";
import { ListPage } from "@/features/tasks/list-page";

export const metadata: Metadata = { title: "List" };
// Signed-in content renders in the browser, after the session is restored.
export const instant = false;

export default function Page() {
  return <ListPage />;
}
