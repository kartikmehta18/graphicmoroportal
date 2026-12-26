"use client";
import type { ReactNode } from "react";
import { SmilePlus, TriangleAlert } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/controls";
import { Markdown } from "@/components/ui/markdown";
import { Popover, useClosePopover } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { MOODS, REACTIONS } from "@/lib/constants";
import { reactToUpdate } from "@/lib/data/updates";
import { dateTimeLabel, timeLabel, toDay } from "@/lib/dates";
import { openTask } from "@/lib/nav";
import type { DailyUpdate } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { hasBlocker, shortDay } from "./helpers";

function Section({ name, text }: { name: string; text: string }) {
  if (!text.trim()) return null;
  return (
    <section className="grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-[4.5rem_minmax(0,1fr)]">
      <h4 className="text-[13px] font-medium text-ink-3 sm:pt-px">{name}</h4>
      <Markdown text={text} />
    </section>
  );
}
export function BlockerText({ text }: { text: string }) {
  return (
    <section className="flex gap-2.5 rounded-lg bg-danger-soft px-3 py-2.5">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0"><h4 className="text-[13px] font-semibold text-danger">Blocked</h4><Markdown text={text} /></div>
    </section>
  );
}
export function LinkedTasks({ ids }: { ids: string[] }) {
  const { tasks, statusOf } = useWorkspace();
  const linked = tasks.filter((t) => ids.includes(t.id));
  if (!linked.length) return null;
  return (
    <ul aria-label="Linked tasks" className="flex flex-wrap gap-1.5">
      {linked.map((t) => (
        <li key={t.id} className="max-w-full min-w-0">
          <button type="button" onClick={() => openTask(t.id)} title={`${t.title} (${statusOf(t).name})`} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-line px-2 text-[13px] hover:border-line-strong hover:bg-sunken">
            <StatusDot status={statusOf(t)} className="size-3.5" /><span className="truncate">{t.title}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
function EmojiList({ onPick }: { onPick: (e: string) => void }) {
  const close = useClosePopover();
  return <div className="flex">{REACTIONS.map((e) => <button key={e} type="button" data-item aria-label={`React with ${e}`} onClick={() => { close(); onPick(e); }} className="size-9 rounded-lg text-lg hover:bg-sunken">{e}</button>)}</div>;
}
function Reactions({ u }: { u: DailyUpdate }) {
  const { wid, uid, person } = useWorkspace();
  const react = (e: string) => attempt(reactToUpdate(wid, u, e), "Your reaction did not save. Try again.");
  const shown = Object.entries(u.reactions).filter(([, ids]) => ids.length);
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map(([e, ids]) => {
        const names = ids.map((id) => (id === uid ? "you" : person(id).name)).join(", ");
        return (
          <button key={e} type="button" aria-pressed={ids.includes(uid)} aria-label={`${e} ${ids.length}, from ${names}`} title={names} onClick={() => react(e)}
            className={cn("inline-flex h-7 items-center gap-1 rounded-full border px-2 text-[13px]", ids.includes(uid) ? "border-brand bg-brand-soft font-medium text-brand-ink" : "border-line hover:bg-sunken")}>
            <span aria-hidden>{e}</span>{ids.length}
          </button>
        );
      })}
      <Popover label="Reactions" className="min-w-0" trigger={(p) => <IconButton icon={SmilePlus} label="Add a reaction" className="size-7" {...p} />}><EmojiList onPick={react} /></Popover>
    </div>
  );
}
export function UpdateCard({ update: u, actions, byDay }: { update: DailyUpdate; actions?: ReactNode; /** Head the card with the day, for one person's history. */ byDay?: boolean }) {
  const { person, uid } = useWorkspace();
  const author = person(u.authorId);
  const mood = MOODS.find((m) => m.id === u.mood);
  const late = toDay(u.createdAt) !== u.day;
  const edited = u.updatedAt - u.createdAt > 60_000;
  const name = byDay ? shortDay(u.day) : `${author.name}${u.authorId === uid ? " (you)" : ""}`;
  return (
    <article aria-label={byDay ? name : `Update from ${author.name}`} className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <header className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        {!byDay && <Avatar person={author} size="md" />}
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{name}</h3>
          <p className="text-xs text-ink-3">Posted {late ? dateTimeLabel(u.createdAt) : timeLabel(u.createdAt)}{edited && ", edited"}{mood && <> <span aria-hidden>· {mood.emoji}</span> Feeling {mood.label.toLowerCase()}</>}</p>
        </div>
        {actions && <div className="flex items-center gap-1">{actions}</div>}
      </header>
      {hasBlocker(u.blockers) && <BlockerText text={u.blockers} />}
      <Section name="Done" text={u.done} />
      <Section name="Today" text={u.today} />
      {!hasBlocker(u.blockers) && <Section name="Blockers" text={u.blockers} />}
      <LinkedTasks ids={u.taskIds} />
      <Reactions u={u} />
    </article>
  );
}
