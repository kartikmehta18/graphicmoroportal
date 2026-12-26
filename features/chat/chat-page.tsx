"use client";
import { useEffect, useEffectEvent, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { MessagesSquare } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState, Spinner } from "@/components/ui/controls";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { openDm } from "@/lib/data/chat";
import { useHref } from "@/lib/nav";
import type { Channel } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { Conversation } from "./conversation";
import { ConversationList } from "./conversation-list";
import { useChannelsReady, useMedia } from "./hooks";

const latestOf = (list: Channel[]) => list.reduce<Channel | null>((best, c) => (!best || (c.lastMessageAt ?? c.createdAt) > (best.lastMessageAt ?? best.createdAt) ? c : best), null);

export function ChatPage() {
  const { wid, uid, channels, members } = useWorkspace();
  const router = useRouter();
  const href = useHref();
  const params = useParams<{ cid?: string }>();
  // Next.js keeps one hidden copy of this page per conversation, and useParams there follows the visible page.
  const [cid] = useState(params.cid ?? null);
  const dm = useSearchParams().get("dm");
  const wide = useMedia("(min-width: 64rem)");
  const ready = useChannelsReady();
  const channel = channels.find((c) => c.id === cid);
  const latest = latestOf(channels.filter((c) => c.memberIds.includes(uid) && (c.type === "channel" || c.lastMessageAt))) ?? latestOf(channels.filter((c) => c.type === "channel"));

  const startDm = useEffectEvent(async (isCurrent: () => boolean) => {
    const known = dm !== uid && members.some((m) => m.id === dm);
    if (!known) toast(dm === uid ? "You can’t message yourself." : "That person is not in this workspace.", { tone: "error" });
    const id = known ? await attempt(openDm(wid, dm!, channels), "The conversation could not be opened. Try again.") : null;
    if (isCurrent()) router.replace(href(id ? `chat/${id}` : "chat"));
  });
  useEffect(() => {
    if (!dm || !ready) return;
    let current = true;
    const t = setTimeout(() => void startDm(() => current), 0);
    return () => { current = false; clearTimeout(t); };
  }, [dm, ready]);

  const goTo = !cid && !dm && ready && wide && latest ? `/w/${wid}/chat/${latest.id}` : null;
  useEffect(() => { if (goTo) router.replace(goTo); }, [goTo, router]);

  const focused = !!cid || !!dm;
  return (
    <div className="flex min-h-0 flex-1">
      <div className={cn("min-w-0 flex-1 flex-col bg-canvas lg:flex lg:w-60 lg:flex-none lg:border-r lg:border-line", focused ? "hidden" : "flex")}><ConversationList active={cid} ready={ready} /></div>
      <div className={cn("min-w-0 flex-1 flex-col bg-surface lg:flex", focused ? "flex" : "hidden")}>
        {channel && !dm ? <Conversation key={channel.id} channel={channel} /> : !ready || dm || goTo ? <><PageHeader title="Chat" /><Spinner label="Opening conversation" /></> : (
          <>
            <PageHeader title="Chat" />
            {cid ? (
              <EmptyState icon={MessagesSquare} title="You can’t open this conversation" action={<Link href={href("chat")} className="inline-flex h-9 items-center rounded-lg bg-brand px-3.5 text-sm font-medium text-on-brand hover:bg-brand-hover">See your conversations</Link>}>It was deleted, or it is private and you are not a member.</EmptyState>
            ) : <EmptyState icon={MessagesSquare} title="No conversations yet">Create a channel or message a teammate from the list on the left.</EmptyState>}
          </>
        )}
      </div>
    </div>
  );
}
