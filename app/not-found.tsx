import Link from "next/link";
import { AuthFrame } from "@/components/shell/auth-frame";

export default function NotFound() {
  return <AuthFrame title="This page does not exist" intro="The link may be old, or the item was deleted."><Link href="/start" className="inline-flex h-10 items-center rounded-lg bg-brand px-4 font-medium text-on-brand hover:bg-brand-hover">Go to your workspace</Link></AuthFrame>;
}
