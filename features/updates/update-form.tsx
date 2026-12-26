"use client";
import { useState, type KeyboardEvent } from "react";
import { endOfDay, subDays } from "date-fns";
import { CornerDownRight, Link2, Plus, X } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { Button, Field, Textarea } from "@/components/ui/controls";
import { plainText } from "@/components/ui/markdown";
import { MenuItem, Popover } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { MOODS } from "@/lib/constants";
import { saveDailyUpdate, type UpdateInput } from "@/lib/data/updates";
import { fromDay } from "@/lib/dates";
import type { DailyUpdate, Day, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { draftKey, hasBlocker, longDay, shortDay, useStored, writeStored } from "./helpers";

const BLANK: UpdateInput = { done: "", today: "", blockers: "", mood: null, taskIds: [] };
export const toInput = ({ done, today, blockers, mood, taskIds }: UpdateInput): UpdateInput => ({ done, today, blockers, mood, taskIds });
const same = (a: UpdateInput, b: UpdateInput) => JSON.stringify(toInput(a)) === JSON.stringify(toInput(b));
const append = (text: string, more: string) => (text.trim() ? `${text.trimEnd()}\n${more}` : more);
/** A list as one readable line: "Client call; Invoices". */
const oneLine = (md: string) => md.split("\n").map((l) => plainText(l.replace(/^\s*([-*]|\d+[.)])\s+(\[[ xX]\]\s)?/, ""))).filter(Boolean).join("; ").slice(0, 180);
const bullet = (t: Task) => `- ${t.title}`;

export function readDraft(raw: string | null): UpdateInput | null {
  if (!raw) return null;
  try { return toInput({ ...BLANK, ...JSON.parse(raw) }); } catch { return null; }
}

/** The text lives in localStorage while it is being written, so a reload or a crash loses nothing. */
export function UpdateForm({ day, isToday, saved, previous }: { day: Day; isToday: boolean; saved: DailyUpdate | null; /** My last update before this day. */ previous: DailyUpdate | null }) {
  const { wid, uid, tasks, isDone, statusOf } = useWorkspace();
  const key = draftKey(wid, uid, day);
  const draft = readDraft(useStored(key));
  const base = saved ? toInput(saved) : BLANK;
  const v = draft ?? base;
  const [busy, setBusy] = useState(false);
  const [empty, setEmpty] = useState(false);

  const change = (patch: Partial<UpdateInput>) => {
    const next = { ...v, ...patch };
    setEmpty(false);
    // Editing a posted update keeps its draft even when unchanged: the draft is what keeps the form open.
    writeStored(key, !saved && same(next, BLANK) ? null : JSON.stringify(next));
  };
  const save = async () => {
    if (busy) return;
    if (!v.done.trim() && !v.today.trim() && !v.blockers.trim()) return setEmpty(true);
    setBusy(true);
    const ok = await attempt(saveDailyUpdate(wid, day, { ...v, done: v.done.trim(), today: v.today.trim(), blockers: v.blockers.trim() }).then(() => true), "Your update was not saved. The text is still here, so try again.");
    setBusy(false);
    if (!ok) return;
    writeStored(key, null);
    toast(saved ? "Changes saved" : "Update posted");
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void save(); }
  };

  const from = previous ? Math.min(previous.createdAt, endOfDay(fromDay(previous.day)).getTime()) : subDays(fromDay(day), 6).getTime();
  const until = endOfDay(fromDay(day)).getTime();
  const mine = tasks.filter((t) => t.assigneeIds.includes(uid) && !v.taskIds.includes(t.id));
  const finished = mine.filter((t) => t.completedAt && t.completedAt > from && t.completedAt <= until && !v.done.includes(bullet(t)));
  const upNext = mine.filter((t) => !isDone(t) && !v.today.includes(bullet(t)) && (statusOf(t).kind === "active" || (t.dueDate && t.dueDate <= day)));
  const add = (field: "done" | "today") => (picked: Task[]) =>
    change({ [field]: append(v[field], picked.map(bullet).join("\n")), taskIds: [...v.taskIds, ...picked.map((t) => t.id)] });
  const whyNext = (t: Task) => (t.dueDate && t.dueDate < day ? "overdue" : t.dueDate === day ? "due" : statusOf(t).name.toLowerCase());
  const planned = previous?.today.trim() ?? "";
  const linked = v.taskIds.map((id) => tasks.find((t) => t.id === id)).filter((t) => !!t);
  const dirty = !!draft && !same(draft, base);

  return (
    <section aria-label="My update" onKeyDown={onKeyDown} className="space-y-4 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="font-display text-base font-semibold">{saved ? "Edit your update" : isToday ? "Your update for today" : `Your update for ${longDay(day)}`}</h3>
        <p className="text-xs text-ink-3">{dirty ? "Draft kept in this browser until you post" : "Markdown works: **bold**, - lists, links"}</p>
      </div>
      {planned && !v.done.includes(planned) && !v.today.includes(planned) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-l-[3px] border-sun pl-3 text-[13px]">
          <p className="min-w-48 flex-1 text-ink-2">On {shortDay(previous!.day)} you planned: <span className="text-ink">{oneLine(planned)}</span></p>
          <div className="flex gap-1.5">
            <Button size="sm" onClick={() => change({ done: append(v.done, planned) })}>Add to done</Button>
            <Button size="sm" onClick={() => change({ today: append(v.today, planned) })}>Carry over</Button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Field label="Done">{(p) => <Textarea {...p} rows={5} maxLength={5000} value={v.done} onChange={(e) => change({ done: e.target.value })} placeholder="What did you finish?" />}</Field>
          <Suggestions title={previous ? `Completed since ${shortDay(previous.day)}` : "Completed in the last week"} tasks={finished} onAdd={add("done")} />
        </div>
        <div className="space-y-2">
          <Field label="Today">{(p) => <Textarea {...p} rows={5} maxLength={5000} value={v.today} onChange={(e) => change({ today: e.target.value })} placeholder="What are you working on?" />}</Field>
          <Suggestions title="Due or in progress" tasks={upNext} note={whyNext} onAdd={add("today")} />
        </div>
      </div>
      <div className="space-y-2">
        <Field label="Blockers">{(p) => <Textarea {...p} rows={2} maxLength={5000} className="min-h-14" value={v.blockers} onChange={(e) => change({ blockers: e.target.value })} placeholder="What is stuck, and who can help? Leave empty if nothing is." />}</Field>
        {previous && hasBlocker(previous.blockers) && !v.blockers.trim() && (
          <button type="button" onClick={() => change({ blockers: previous.blockers })} className="flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[13px] text-ink-2 hover:bg-sunken">
            <CornerDownRight className="size-3.5 shrink-0" aria-hidden /><span className="truncate">Still blocked: {oneLine(previous.blockers)}</span>
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {linked.map((t) => (
          <span key={t.id} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-line pl-2 text-[13px]">
            <StatusDot status={statusOf(t)} className="size-3.5" /><span className="truncate">{t.title}</span>
            <button type="button" aria-label={`Unlink ${t.title}`} onClick={() => change({ taskIds: v.taskIds.filter((x) => x !== t.id) })} className="flex h-full w-6 items-center justify-center rounded-r-md text-ink-3 hover:bg-sunken hover:text-ink"><X className="size-3.5" aria-hidden /></button>
          </span>
        ))}
        <Popover label="Link tasks" className="w-80" trigger={(p) => <Button size="sm" variant="ghost" icon={Link2} {...p}>Link a task</Button>}>
          <TaskSearch value={v.taskIds} onToggle={(id) => change({ taskIds: v.taskIds.includes(id) ? v.taskIds.filter((x) => x !== id) : [...v.taskIds, id] })} />
        </Popover>
      </div>
      {empty && <p role="alert" className="text-sm text-danger">Write something in Done, Today or Blockers first.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <div role="group" aria-label="How is it going? Optional" className="flex flex-wrap gap-1">
          {MOODS.map((m) => (
            <button key={m.id} type="button" aria-pressed={v.mood === m.id} onClick={() => change({ mood: v.mood === m.id ? null : m.id })}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px]", v.mood === m.id ? "bg-sun-soft font-semibold text-sun-ink ring-1 ring-sun" : "text-ink-2 hover:bg-sunken")}>
              <span aria-hidden>{m.emoji}</span>{m.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          {(saved || dirty) && <Button variant="ghost" onClick={() => writeStored(key, null)}>{saved ? "Cancel" : "Clear draft"}</Button>}
          <Button variant="primary" busy={busy} onClick={save} title="Ctrl+Enter">{saved ? "Save changes" : "Post update"}</Button>
        </div>
      </div>
    </section>
  );
}

function Suggestions({ title, tasks, note, onAdd }: { title: string; tasks: Task[]; note?: (t: Task) => string; onAdd: (t: Task[]) => void }) {
  const [all, setAll] = useState(false);
  if (!tasks.length) return null;
  return (
    <div>
      <div className="flex items-center justify-between text-xs text-ink-3">
        <p>{title}</p>
        {tasks.length > 1 && <button type="button" className="rounded px-1.5 py-0.5 font-medium text-brand-ink hover:bg-brand-soft" onClick={() => onAdd(tasks)}>Add all {tasks.length}</button>}
      </div>
      <ul>
        {tasks.slice(0, all ? undefined : 4).map((t) => (
          <li key={t.id}>
            <button type="button" aria-label={`Add ${t.title}`} onClick={() => onAdd([t])} className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[13px] text-ink-2 hover:bg-sunken hover:text-ink">
              <Plus className="size-3.5 shrink-0 text-brand" aria-hidden /><span className="min-w-0 flex-1 truncate">{t.title}</span>{note && <span className="shrink-0 text-xs text-ink-3">{note(t)}</span>}
            </button>
          </li>
        ))}
      </ul>
      {tasks.length > 4 && !all && <button type="button" onClick={() => setAll(true)} className="rounded-md px-1.5 py-1 text-[13px] text-ink-3 hover:bg-sunken hover:text-ink">Show {tasks.length - 4} more</button>}
    </div>
  );
}
function TaskSearch({ value, onToggle }: { value: string[]; onToggle: (id: string) => void }) {
  const { uid, tasks, statusOf, isDone } = useWorkspace();
  const [q, setQ] = useState("");
  const rank = (t: Task) => (t.assigneeIds.includes(uid) ? 0 : 2) + (isDone(t) ? 1 : 0);
  const found = tasks.filter((t) => t.title.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => rank(a) - rank(b)).slice(0, 8);
  return (
    <>
      <input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a task" aria-label="Find a task" className="mb-1 w-full border-b border-line bg-transparent px-2.5 pt-1.5 pb-2 text-sm outline-none" />
      {found.map((t) => <MenuItem key={t.id} keepOpen before={<StatusDot status={statusOf(t)} />} selected={value.includes(t.id)} onSelect={() => onToggle(t.id)}>{t.title}</MenuItem>)}
      {!found.length && <p className="p-3 text-center text-sm text-ink-3">{tasks.length ? "No task matches that." : "There are no tasks in this workspace yet."}</p>}
    </>
  );
}
