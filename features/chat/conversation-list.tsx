"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Compass, Hash, Lock, Plus, SquarePen } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { IconButton, Spinner } from "@/components/ui/controls";
import { cn } from "@/lib/cn";
import { useHref } from "@/lib/nav";
import type { Channel } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { BrowseDialog, NewChannelDialog, NewMessageDialog } from "./channel-dialogs";
import { useChannelLabel } from "./hooks";

const ROW = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm lg:py-1.5";

function Section({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="mb-4">
      <div className="flex items-center justify-between pl-2.5"><h2 className="text-[13px] font-semibold text-ink-2">{title}</h2>{action}</div>
      <ul className="space-y-px">{children}</ul>
    </section>
  );
}

export function ConversationList({ active, ready }: { active: string | null; ready: boolean }) {
  const { uid, channels, isUnread } = useWorkspace();
  const { other, label } = useChannelLabel();
  const router = useRouter();
  const href = useHref();
  const [dlg, setDlg] = useState<"channel" | "browse" | "dm" | null>(null);
  const close = () => setDlg(null);
  const open = (id: string) => router.push(href(`chat/${id}`));

  const inChannels = channels.filter((c) => c.type === "channel" && (c.memberIds.includes(uid) || c.id === active));
  // Someone opening a message box to you without writing anything is not worth a row.
  const dms = channels.filter((c) => c.type === "dm" && (c.lastMessageAt || c.createdBy === uid || c.id === active))
    .sort((a, b) => (b.lastMessageAt ?? b.createdAt) - (a.lastMessageAt ?? a.createdAt));
  const joinable = channels.filter((c) => c.type === "channel" && !c.memberIds.includes(uid)).length;

  const row = (c: Channel) => {
    const mate = other(c);
    const unread = isUnread(c) && c.id !== active;
    const Icon = c.private ? Lock : Hash;
    return (
      <li key={c.id}>
        <Link href={href(`chat/${c.id}`)} aria-current={c.id === active ? "page" : undefined}
          className={cn(ROW, c.id === active ? "bg-brand-soft font-medium text-brand-ink" : unread ? "font-bold text-ink hover:bg-sunken" : "text-ink-2 hover:bg-sunken")}>
          {mate ? <Avatar person={mate} size="xs" /> : <span className="flex w-5 shrink-0 justify-center"><Icon className="size-4 opacity-70" aria-hidden /></span>}
          <span className="min-w-0 flex-1 truncate">{label(c)}{c.private && !mate && <span className="sr-only"> (private)</span>}</span>
          {unread && <><span className="size-2 shrink-0 rounded-full bg-sun ring-1 ring-sun-ink/30" aria-hidden /><span className="sr-only">, new messages</span></>}
        </Link>
      </li>
    );
  };
  return (
    <>
      <PageHeader title="Chat" />
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {!ready && !channels.length ? <Spinner label="Loading conversations" /> : (
          <>
            <Section title="Channels" action={<IconButton icon={Plus} label="New channel" onClick={() => setDlg("channel")} />}>
              {inChannels.map(row)}
              <li><button type="button" onClick={() => setDlg("browse")} className={cn(ROW, "text-ink-3 hover:bg-sunken hover:text-ink")}><span className="flex w-5 shrink-0 justify-center"><Compass className="size-4" aria-hidden /></span>Browse channels{joinable > 0 && <span className="ml-auto text-xs">{joinable} to join</span>}</button></li>
            </Section>
            <Section title="Direct messages" action={<IconButton icon={SquarePen} label="New message" onClick={() => setDlg("dm")} />}>
              {dms.map(row)}
              {!dms.length && <li className="px-2.5 py-1 text-[13px] text-ink-3">Nobody here yet. Use the pencil button to message a teammate.</li>}
            </Section>
          </>
        )}
      </div>
      {dlg === "channel" && <NewChannelDialog onClose={close} onCreated={open} />}
      {dlg === "browse" && <BrowseDialog onClose={close} onOpen={open} onCreate={() => setDlg("channel")} />}
      {dlg === "dm" && <NewMessageDialog onClose={close} onPick={(id) => router.push(href(`chat?dm=${id}`))} />}
    </>
  );
}
