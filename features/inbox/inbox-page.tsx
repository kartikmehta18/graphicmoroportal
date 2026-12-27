"use client";
import { useState, type MouseEvent } from "react";
import Link from "next/link";
import { AlarmClock, AtSign, Bell, CalendarClock, CheckCheck, Clock, Inbox, Mail, MailOpen, MessageSquare, MessagesSquare, Settings2, Sunrise, Trash2, UserCheck, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button, EmptyState, IconButton, Select, Tabs } from "@/components/ui/controls";
import { plainText } from "@/components/ui/markdown";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { deleteNotification, markAllRead, setNotificationRead } from "@/lib/data/notifications";
import { dayLabel, timeLabel, toDay } from "@/lib/dates";
import { useHref } from "@/lib/nav";
import type { Notification, NotificationKind } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

const KINDS: Record<NotificationKind, { label: string; icon: LucideIcon }> = {
  assigned: { label: "Assignments", icon: UserCheck },
  mention: { label: "Mentions", icon: AtSign },
  comment: { label: "Comments", icon: MessageSquare },
  chat: { label: "Chat replies", icon: MessagesSquare },
  due: { label: "Due dates", icon: Clock },
  post: { label: "Posts", icon: CalendarClock },
  update: { label: "Daily updates", icon: Sunrise },
  reminder: { label: "Update reminders", icon: AlarmClock },
};
const PAGE = 100;

/** The row is about to leave the list, so hand focus to a neighbour. */
function focusNeighbour(e: MouseEvent<HTMLButtonElement>) {
  const rows = [...document.querySelectorAll<HTMLElement>("[data-inbox-row]")];
  const i = rows.findIndex((r) => r.contains(e.currentTarget));
  (rows[i + 1] ?? rows[i - 1])?.querySelector<HTMLElement>("a")?.focus();
}

export function InboxPage() {
  const { wid, notifications } = useWorkspace();
  const [tab, setTab] = useState<"unread" | "all">("unread");
  const [kind, setKind] = useState<NotificationKind | "any">("any");
  const [limit, setLimit] = useState(PAGE);
  const ofKind = notifications.filter((n) => kind === "any" || n.kind === kind);
  const unread = ofKind.filter((n) => !n.read);
  const shown = tab === "unread" ? unread : ofKind;
  const days = new Map<string, Notification[]>();
  shown.slice(0, limit).forEach((n) => { const d = toDay(n.createdAt); days.set(d, [...(days.get(d) ?? []), n]); });
  const reset = () => setLimit(PAGE);
  const href = useHref();

  return (
    <>
      <PageHeader title="Inbox" actions={<><Link href={href("settings?tab=notifications")} aria-label="Notification settings" title="Notification settings" className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-sunken hover:text-ink"><Settings2 className="size-4" aria-hidden /></Link><Button size="sm" icon={CheckCheck} disabled={!unread.length} onClick={() => void attempt(markAllRead(wid, unread))}>{kind === "any" ? "Mark all read" : "Mark these read"}</Button></>}>
        <Tabs label="Which notifications" value={tab} onChange={(t) => { setTab(t); reset(); }} items={[{ id: "unread", label: unread.length ? `Unread (${unread.length})` : "Unread" }, { id: "all", label: "All" }]} />
        <Select aria-label="Kind of notification" value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); reset(); }} className="!h-8 !w-auto text-[13px]">
          <option value="any">Every kind</option>
          {Object.entries(KINDS).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}
        </Select>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {shown.length ? (
          <div className="mx-auto max-w-3xl px-3 py-4 sm:px-6">
            {[...days].map(([day, items]) => (
              <section key={day} aria-label={dayLabel(day)} className="mb-5">
                <h2 className="px-3 pb-1.5 text-[13px] font-medium text-ink-3">{dayLabel(day)}</h2>
                <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                  {items.map((n) => <Row key={n.id} item={n} leaves={tab === "unread"} />)}
                </ul>
              </section>
            ))}
            {shown.length > limit && <div className="flex justify-center"><Button size="sm" onClick={() => setLimit(limit + PAGE)}>Show older</Button></div>}
          </div>
        ) : tab === "unread" && ofKind.length ? (
          <EmptyState icon={MailOpen} title="You have read everything" action={<Button size="sm" onClick={() => setTab("all")}>Show all notifications</Button>}>New assignments, mentions and replies show up here.</EmptyState>
        ) : kind !== "any" && notifications.length ? (
          <EmptyState icon={KINDS[kind].icon} title={`No ${KINDS[kind].label.toLowerCase()} here`} action={<Button size="sm" onClick={() => setKind("any")}>Show every kind</Button>} />
        ) : (
          <EmptyState icon={Inbox} title="Nothing in your inbox">When a teammate assigns you a task, mentions you with @, replies to you or posts an update, it lands here.</EmptyState>
        )}
      </div>
    </>
  );
}

function Row({ item: n, leaves }: { item: Notification; leaves: boolean }) {
  const { wid, members } = useWorkspace();
  const href = useHref();
  const actor = members.find((m) => m.id === n.actorId);
  const { label, icon: Icon } = KINDS[n.kind] ?? { label: "Notification", icon: Bell };
  const mark = (read: boolean) => void attempt(setNotificationRead(wid, n.id, read));
  return (
    <li data-inbox-row className="group flex items-start gap-1 pr-2 hover:bg-sunken focus-within:bg-sunken">
      <Link href={href(n.href)} onClick={() => { if (!n.read) mark(true); }} className="flex min-w-0 flex-1 items-start gap-3 rounded-lg py-2.5 pl-3 -outline-offset-2">
        <span className="flex h-8 w-2 shrink-0 items-center">{!n.read && <span className="size-2 rounded-full bg-sun"><span className="sr-only">Unread</span></span>}</span>
        {actor ? <Avatar person={actor} size="md" /> : <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-ink"><Icon className="size-4" aria-hidden /></span>}
        <span className="min-w-0 flex-1">
          <span className={cn("block text-sm break-words", n.read ? "text-ink-2" : "font-semibold")}>{n.title}</span>
          {n.body && <span className="line-clamp-2 text-[13px] break-words text-ink-2">{plainText(n.body)}</span>}
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3"><Icon className="size-3.5 shrink-0" aria-hidden /><span className="truncate">{actor ? <><span className="sr-only">{label} from </span>{actor.name}</> : label}</span><time className="shrink-0">{timeLabel(n.createdAt)}</time></span>
        </span>
      </Link>
      <span className="flex shrink-0 pt-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
        <IconButton icon={n.read ? Mail : MailOpen} label={n.read ? "Mark as unread" : "Mark as read"} onClick={(e) => { if (leaves) focusNeighbour(e); mark(!n.read); }} />
        <IconButton icon={Trash2} label="Delete notification" onClick={(e) => { focusNeighbour(e); void attempt(deleteNotification(wid, n.id)); }} />
      </span>
    </li>
  );
}
