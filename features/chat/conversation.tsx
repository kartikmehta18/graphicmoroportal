"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowLeft, Hash, Lock, LogOut, MoreHorizontal, Pencil, Trash2, Users } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button, ErrorNote, IconButton, Spinner } from "@/components/ui/controls";
import { ConfirmDialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { deleteChannel, markChannelRead, messagesCol, sendMessage, setChannelMember } from "@/lib/data/chat";
import { ref } from "@/lib/data/core";
import { dayLabel, toDay } from "@/lib/dates";
import { useLiveDoc } from "@/lib/live";
import { setParam, useHref } from "@/lib/nav";
import type { Channel } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { EditChannelDialog, MembersDialog } from "./channel-dialogs";
import { Composer } from "./composer";
import { useChannelLabel, useMedia, useMessages, useStickyScroll, useTabVisible } from "./hooks";
import { Feed } from "./message-row";
import { ThreadPane } from "./thread-pane";

export function Conversation({ channel }: { channel: Channel }) {
  const { wid, uid, members, isUnread } = useWorkspace();
  const { other, hashed } = useChannelLabel();
  const thread = useSearchParams().get("thread");
  const wide = useMedia("(min-width: 64rem)");
  const visible = useTabVisible();
  const [visit, setVisit] = useState(0);
  // Messages by others in this window get the "New messages" line above them. Null until both reads have loaded.
  const [fresh, setFresh] = useState<{ from: number; to: number } | null>(null);

  const { items, ready, loading, error, hasMore, loadMore } = useMessages(`messages/${channel.id}/${visit}`, () => messagesCol(wid, channel.id));
  const reads = useLiveDoc<{ channels?: Record<string, number> }>(`chat-reads/${wid}/${uid}/${visit}`, () => ref(wid, "reads", uid));
  // The first messages can come from a stale cache; the channel itself is always live.
  const newest = Math.max(items.at(-1)?.createdAt ?? 0, channel.lastMessageAt ?? 0);
  if (!fresh && ready && !loading && !reads.loading) setFresh({ from: reads.data?.channels?.[channel.id] ?? Infinity, to: newest });
  const lineId = fresh && items.find((m) => m.createdAt > fresh.from && m.createdAt <= fresh.to && m.authorId !== uid)?.id;

  const onVisibility = useEffectEvent(() => {
    const hidden = document.visibilityState === "hidden";
    setFresh((f) => f && (hidden ? { from: newest, to: Infinity } : { ...f, to: newest }));
  });
  useEffect(() => {
    const cb = () => onVisibility();
    document.addEventListener("visibilitychange", cb);
    // Next.js keeps this page mounted after leaving it, so the next visit has to start over.
    return () => { document.removeEventListener("visibilitychange", cb); setVisit((v) => v + 1); setFresh(null); };
  }, []);

  const joined = channel.memberIds.includes(uid);
  const neverRead = joined && !reads.loading && !reads.data?.channels?.[channel.id];
  const mustMark = visible && !!fresh && (neverRead || isUnread(channel));
  useEffect(() => {
    if (mustMark) markChannelRead(wid, channel.id).catch((e) => console.warn("Could not mark the channel read", e));
  }, [mustMark, wid, channel.id, channel.lastMessageAt]);

  const { boxRef, innerRef, onScroll, toBottom, away, hasNew } = useStickyScroll(items, ready && !!fresh, thread ? `[data-mid="${CSS.escape(thread)}"]` : "[data-unread]");

  const lastThread = useRef<string | null>(null);
  useEffect(() => {
    if (!thread && lastThread.current) boxRef.current?.querySelector<HTMLElement>(`[data-mid="${CSS.escape(lastThread.current)}"] [data-thread]`)?.focus({ preventScroll: true });
    lastThread.current = thread;
  }, [thread, boxRef]);

  const mate = other(channel);
  const gone = !!mate && !members.some((m) => m.id === mate.id);
  const canPost = joined && !gone;
  return (
    <>
      <Header channel={channel} joined={joined} />
      <div className="@container flex min-h-0 flex-1">
        <div className={`min-w-0 flex-1 flex-col ${thread ? "hidden @3xl:flex" : "flex"}`}>
          <div className="relative min-h-0 flex-1">
            <div ref={boxRef} onScroll={onScroll} tabIndex={0} role="log" aria-label={`Messages in ${hashed(channel)}`} className="h-full overflow-y-auto [overflow-anchor:none]">
              <div ref={innerRef} className="flex min-h-full flex-col justify-end pb-3">
                {error ? <div className="p-4 sm:px-6"><ErrorNote>These messages could not be loaded. Reload the page to try again.</ErrorNote></div>
                  : !ready ? <Spinner label="Loading messages" />
                    : hasMore ? <div className="py-3 text-center"><Button size="sm" variant="ghost" busy={loading} onClick={loadMore}>Load earlier</Button></div>
                      : <Beginning channel={channel} empty={!items.length} />}
                <Feed items={items} lineId={lineId} channel={channel} activeId={thread} onOpenThread={(id) => setParam("thread", id)} />
              </div>
            </div>
            {away && <Button size="sm" variant={hasNew ? "primary" : "secondary"} icon={ArrowDown} className="absolute bottom-2 left-1/2 -translate-x-1/2 shadow-pop" onClick={toBottom}>{hasNew ? "New messages" : "Jump to latest"}</Button>}
          </div>
          {canPost ? <Composer channel={channel} autoFocus={wide && !thread} label={`Message ${hashed(channel)}`} placeholder={`Message ${hashed(channel)}`} onSend={(text, mentions) => { toBottom(); return sendMessage(wid, channel, text, mentions); }} />
            : gone ? <p className="shrink-0 border-t border-line px-4 py-3 text-sm text-ink-3 sm:px-6">This person has left the workspace, so you can’t send new messages here.</p>
              : (
                <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line px-4 py-3 sm:px-6">
                  <p className="min-w-0 flex-1 text-sm text-ink-2">You’re reading {hashed(channel)}. Join to write here and see when there’s something new.</p>
                  <Button variant="primary" onClick={() => void attempt(setChannelMember(wid, channel.id, uid, true))}>Join channel</Button>
                </div>
              )}
        </div>
        {thread && (known(items, thread) || ready) && <ThreadPane key={thread} channel={channel} id={thread} known={known(items, thread)} canPost={canPost} onClose={() => setParam("thread", null)} />}
        {thread && !ready && <div className="w-full @3xl:w-88"><Spinner label="Opening thread" /></div>}
      </div>
    </>
  );
}
const known = <T extends { id: string }>(items: T[], id: string) => items.find((m) => m.id === id) ?? null;

function Beginning({ channel, empty }: { channel: Channel; empty: boolean }) {
  const { person } = useWorkspace();
  const { other } = useChannelLabel();
  const mate = other(channel);
  const created = dayLabel(toDay(channel.createdAt)); // "Today", "Yesterday" or "12 Jan"
  return (
    <div className="px-4 pt-8 pb-2 sm:px-6">
      <p className="font-display text-xl font-semibold">{mate ? mate.name : `#${channel.name}`}</p>
      <p className="mt-0.5 max-w-prose text-sm text-ink-2">
        {mate ? "Only the two of you can read these messages." : `${person(channel.createdBy).name} created this ${channel.private ? "private " : ""}channel ${/day$/.test(created) ? created.toLowerCase() : `on ${created}`}.`}
        {!mate && channel.topic && ` ${channel.topic}`}
      </p>
      {empty && <p className="mt-2 text-sm text-ink-3">No messages yet. {mate ? `Write the first one to ${mate.name.split(" ")[0]} below.` : "Write the first one below, and use @ to bring someone in."}</p>}
    </div>
  );
}

function Header({ channel, joined }: { channel: Channel; joined: boolean }) {
  const { wid, uid, isAdmin } = useWorkspace();
  const { other, label } = useChannelLabel();
  const router = useRouter();
  const href = useHref();
  const [dlg, setDlg] = useState<"members" | "edit" | "leave" | "delete" | null>(null);
  const close = () => setDlg(null);
  const mate = other(channel);
  const about = mate ? mate.title : channel.topic;
  const Icon = channel.private ? Lock : Hash;
  const lastOne = channel.private && channel.memberIds.length === 1;
  const mayDelete = channel.createdBy === uid || isAdmin;
  return (
    <>
      <PageHeader
        title={
          <span className="flex min-w-0 items-center gap-2">
            <Link href={href("chat")} aria-label="All conversations" className="-ml-1 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-2 hover:bg-sunken lg:hidden"><ArrowLeft className="size-4" aria-hidden /></Link>
            {mate ? <Avatar person={mate} /> : <Icon className="size-4 shrink-0 text-ink-3" aria-label={channel.private ? "Private channel" : undefined} aria-hidden={!channel.private} />}
            <span className="truncate">{label(channel)}</span>
            {about && <span className="hidden min-w-0 flex-1 truncate pt-0.5 font-sans text-[13px] font-normal text-ink-3 md:block">{about}</span>}
          </span>
        }
        actions={!mate && (
          <>
            <Button size="sm" variant="ghost" icon={Users} aria-label={`Members: ${channel.memberIds.length}`} title="Members" onClick={() => setDlg("members")}>{channel.memberIds.length}</Button>
            <Menu label="Channel options" align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label="Channel options" {...p} />}>
              <MenuItem icon={Users} onSelect={() => setDlg("members")}>Members</MenuItem>
              <MenuItem icon={Pencil} onSelect={() => setDlg("edit")}>Edit name and topic</MenuItem>
              {(joined || mayDelete) && <MenuSeparator />}
              {joined && <MenuItem icon={LogOut} disabled={lastOne} onSelect={() => (channel.private ? setDlg("leave") : void attempt(setChannelMember(wid, channel.id, uid, false)))}>{lastOne ? "You’re the only member" : "Leave channel"}</MenuItem>}
              {mayDelete && <MenuItem icon={Trash2} danger onSelect={() => setDlg("delete")}>Delete channel</MenuItem>}
            </Menu>
          </>
        )}
      />
      {dlg === "members" && <MembersDialog channel={channel} onClose={close} />}
      {dlg === "edit" && <EditChannelDialog channel={channel} onClose={close} />}
      {dlg === "leave" && (
        <ConfirmDialog title={`Leave ${channel.name}?`} confirmLabel="Leave channel" onClose={close} onConfirm={() => { router.replace(href("chat")); return attempt(setChannelMember(wid, channel.id, uid, false)); }}>
          This channel is private. To read it again, a member has to add you back.
        </ConfirmDialog>
      )}
      {dlg === "delete" && (
        <ConfirmDialog title={`Delete #${channel.name}?`} confirmLabel="Delete channel" onClose={close} onConfirm={async () => { if (await attempt(deleteChannel(wid, channel.id).then(() => true), "The channel was not deleted. Check your connection and try again.")) router.replace(href("chat")); /* later, or Chat reopens it as the latest one */ }}>
          The channel and all its messages disappear for everyone. This can’t be undone.
        </ConfirmDialog>
      )}
    </>
  );
}
