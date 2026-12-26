"use client";
import { Fragment, useState } from "react";
import Link from "next/link";
import { CalendarClock, Link2, ListPlus, MessageSquareReply, MoreHorizontal, Pencil, SmilePlus, Trash2 } from "lucide-react";
import { MentionInput, useMentionInput } from "@/components/mention-input";
import { useShell } from "@/components/shell/shell-context";
import { Avatar } from "@/components/ui/avatar";
import { Button, IconButton } from "@/components/ui/controls";
import { Markdown, plainText } from "@/components/ui/markdown";
import { ConfirmDialog, Menu, MenuItem, MenuSeparator, Popover } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { REACTIONS } from "@/lib/constants";
import { deleteMessage, editMessage, toggleReaction } from "@/lib/data/chat";
import { dateTimeLabel, dayLabel, timeLabel, toDay } from "@/lib/dates";
import { useHref } from "@/lib/nav";
import type { Channel, Message } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { EmojiGrid, MAX_LENGTH } from "./composer";
import { useChannelLabel } from "./hooks";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const repliesLabel = (n: number) => plural(n, "reply", "replies");
const shortWhen = (ms: number) => (dayLabel(toDay(ms)) === "Today" ? timeLabel(ms) : dateTimeLabel(ms));

interface Shared { channel: Channel; /** Set when the rows are replies in a thread. */ parentId?: string; onOpenThread?: (id: string) => void; activeId?: string | null }

/** Messages with day separators, the "New" line, and runs from one person grouped. */
export function Feed({ items, lineId, ...rest }: Shared & { items: Message[]; lineId?: string | null }) {
  return (
    <ol>
      {items.map((m, i) => {
        const prev = items[i - 1];
        const newDay = !prev || toDay(prev.createdAt) !== toDay(m.createdAt);
        const line = m.id === lineId;
        const grouped = !newDay && !line && prev.authorId === m.authorId && !m.postId && !prev.postId && m.createdAt - prev.createdAt < 5 * 60_000;
        return (
          <Fragment key={m.id}>
            {newDay && <li className="flex items-center gap-3 px-4 pt-4 pb-1 text-xs font-medium text-ink-3 sm:px-6"><span className="h-px flex-1 bg-line" />{dayLabel(toDay(m.createdAt))}<span className="h-px flex-1 bg-line" /></li>}
            {line && <li data-unread className="flex items-center gap-2 px-4 pt-2 text-xs font-semibold text-sun-ink sm:px-6"><span className="h-0.5 flex-1 rounded-full bg-sun" />New messages<span className="h-0.5 w-4 rounded-full bg-sun" /></li>}
            <li data-mid={m.id}><MessageRow m={m} grouped={grouped} {...rest} /></li>
          </Fragment>
        );
      })}
    </ol>
  );
}

function EditTools({ onCancel }: { onCancel: () => void }) {
  const { submit, canSubmit } = useMentionInput();
  return <div className="flex justify-end gap-1.5 px-1.5 pb-1.5"><Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button><Button size="sm" variant="primary" disabled={!canSubmit} onClick={submit}>Save</Button></div>;
}

export function MessageRow({ m, grouped, channel, parentId, onOpenThread, activeId }: Shared & { m: Message; grouped?: boolean }) {
  const { wid, uid, person, isAdmin } = useWorkspace();
  const { newTask } = useShell();
  const { hashed } = useChannelLabel();
  const href = useHref();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const author = person(m.authorId);
  const own = m.authorId === uid;
  const mayDelete = own || (isAdmin && channel.type === "channel");
  const mid = parentId ?? m.id;
  const replyId = parentId ? m.id : undefined;
  const url = () => `${window.location.origin}${href(`chat/${channel.id}`)}?thread=${mid}`;
  const reactions = Object.entries(m.reactions ?? {}).filter(([, ids]) => ids.length)
    .sort(([a], [b]) => (REACTIONS.indexOf(a) + 1 || 99) - (REACTIONS.indexOf(b) + 1 || 99));

  const react = (emoji: string) => void attempt(toggleReaction(wid, channel.id, { id: mid, reactions: m.reactions ?? {} }, emoji, replyId));
  const copy = () => void navigator.clipboard.writeText(url()).then(() => toast("Link copied"), () => toast("Your browser blocked copying the link.", { tone: "error" }));
  const toTask = () => {
    const first = plainText(m.text.split("\n").find((l) => plainText(l)) ?? "");
    const place = channel.type === "dm" ? "a direct message" : hashed(channel);
    newTask({ title: first.length > 120 ? `${first.slice(0, 117)}...` : first, description: `${m.text}\n\nFrom ${author.name} in [${place}](${url()})` });
  };
  const save = async (text: string) => {
    if (text.length > MAX_LENGTH) { toast(`Messages can be up to ${MAX_LENGTH.toLocaleString()} characters.`, { tone: "error" }); return false; }
    setEditing(false);
    if (text !== m.text) void attempt(editMessage(wid, channel.id, mid, text, replyId));
  };

  return (
    <article aria-label={`${author.name}, ${dateTimeLabel(m.createdAt)}`} className={cn("group relative flex gap-3 px-4 sm:px-6", grouped ? "py-0.5" : "pt-2 pb-0.5", activeId === m.id ? "bg-brand-soft/50" : "hover:bg-canvas")}>
      <div className="w-8 shrink-0">
        {grouped ? <time className="block pt-0.5 text-right text-[10px] leading-5 whitespace-nowrap text-ink-3 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100" title={dateTimeLabel(m.createdAt)}>{timeLabel(m.createdAt).replace(/ [AP]M/, "")}</time> : <Avatar person={author} size="md" />}
      </div>
      <div className="min-w-0 flex-1 pointer-coarse:pr-8">
        {!grouped && (
          <p className="flex flex-wrap items-baseline gap-x-2 leading-5">
            <span className="font-semibold">{author.name}</span><time className="text-xs text-ink-3" title={dateTimeLabel(m.createdAt)}>{timeLabel(m.createdAt)}</time>
            {m.postId && <Link href={href(`planner?post=${m.postId}`)} className="inline-flex items-center gap-1 self-center rounded-md bg-sun-soft px-1.5 text-xs font-medium text-sun-ink hover:underline"><CalendarClock className="size-3" aria-hidden />From the post planner</Link>}
          </p>
        )}
        {editing ? (
          <div className="py-1"><MentionInput autoFocus label="Edit message" placeholder="Message" initialText={m.text} audience={channel.private ? channel.memberIds : undefined} onSubmit={save} onCancel={() => setEditing(false)} footer={<EditTools onCancel={() => setEditing(false)} />} /></div>
        ) : (
          <><Markdown text={m.text} />{m.editedAt && <span className="text-xs text-ink-3" title={dateTimeLabel(m.editedAt)}>Edited</span>}</>
        )}
        {reactions.length > 0 && (
          <div className="mt-1 mb-0.5 flex flex-wrap gap-1">
            {reactions.map(([emoji, ids]) => {
              const names = ids.map((id) => (id === uid ? "you" : person(id).name)).join(", ");
              const mine = ids.includes(uid);
              return <button key={emoji} type="button" aria-pressed={mine} aria-label={`${emoji} ${ids.length}, from ${names}`} title={names} onClick={() => react(emoji)}
                className={cn("inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs tabular-nums", mine ? "border-brand bg-brand-soft font-semibold text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-line-strong")}><span className="text-sm leading-none">{emoji}</span>{ids.length}</button>;
            })}
          </div>
        )}
        {onOpenThread && m.replyCount > 0 && (
          <button type="button" data-thread onClick={() => onOpenThread(m.id)} className="mt-0.5 mb-0.5 -ml-1.5 inline-flex items-center gap-2 rounded-lg px-1.5 py-0.5 text-[13px] hover:bg-sunken">
            <span className="font-medium text-brand-ink">{repliesLabel(m.replyCount)}</span>{m.lastReplyAt && <span className="text-xs text-ink-3">last at {shortWhen(m.lastReplyAt)}</span>}
          </button>
        )}
      </div>
      {!editing && (
        <div className="absolute top-0 right-3 flex -translate-y-1/3 rounded-lg border border-line bg-surface opacity-0 shadow-sm group-focus-within:opacity-100 group-hover:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:top-1 pointer-coarse:right-1.5 pointer-coarse:translate-y-0 pointer-coarse:border-0 pointer-coarse:bg-transparent pointer-coarse:opacity-100 pointer-coarse:shadow-none">
          <Popover label="React" align="end" wrapperClassName="pointer-coarse:hidden" trigger={(p) => <IconButton icon={SmilePlus} label="Add reaction" className="!size-7" {...p} />}>
            <EmojiGrid emoji={REACTIONS} onPick={react} name={(e) => `React with ${e}`} />
          </Popover>
          {onOpenThread && <IconButton icon={MessageSquareReply} label="Reply in thread" className="!size-7 pointer-coarse:hidden" onClick={() => onOpenThread(m.id)} />}
          <Menu label="Message options" align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label="Message options" className="!size-7" {...p} />}>
            <div className="hidden pointer-coarse:block"><EmojiGrid emoji={REACTIONS} onPick={react} name={(e) => `React with ${e}`} /><MenuSeparator /></div>
            {onOpenThread && <MenuItem icon={MessageSquareReply} onSelect={() => onOpenThread(m.id)}>Reply in thread</MenuItem>}
            <MenuItem icon={ListPlus} onSelect={toTask}>Create task from message</MenuItem>
            <MenuItem icon={Link2} onSelect={copy}>Copy link</MenuItem>
            {(own || mayDelete) && <MenuSeparator />}
            {own && <MenuItem icon={Pencil} onSelect={() => setEditing(true)}>Edit</MenuItem>}
            {mayDelete && <MenuItem icon={Trash2} danger onSelect={() => setDeleting(true)}>Delete</MenuItem>}
          </Menu>
        </div>
      )}
      {deleting && (
        <ConfirmDialog title="Delete this message?" confirmLabel="Delete message" onClose={() => setDeleting(false)} onConfirm={() => attempt(deleteMessage(wid, channel.id, mid, replyId))}>
          It disappears for everyone{!parentId && m.replyCount > 0 ? `, along with its ${repliesLabel(m.replyCount)}` : ""}. This can’t be undone.
        </ConfirmDialog>
      )}
    </article>
  );
}
