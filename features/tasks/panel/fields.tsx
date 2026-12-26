"use client";
import { useState, type ReactNode } from "react";
import { AlertTriangle, Plus, X } from "lucide-react";
import { DatePicker, PeoplePicker, PriorityPicker, StatusPicker } from "@/components/pickers";
import { Avatar } from "@/components/ui/avatar";
import { MenuItem, MenuLabel, Popover } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { priorityOf } from "@/lib/constants";
import { toggleAssignee, updateTask } from "@/lib/data/tasks";
import { minutesLabel, today } from "@/lib/dates";
import type { Status, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { RepeatField } from "@/features/recurrence/repeat-field";
import { parseDuration } from "@/features/time/duration";
import { exactDay, quote } from "./helpers";
import { GrowingText } from "./parts";
import { ConflictNote, useDraft } from "./use-draft";

export function TitleField({ task }: { task: Task }) {
  const { wid } = useWorkspace();
  const draft = useDraft(task.title, (next) => {
    const title = next.replace(/\s+/g, " ").trim();
    return title && title !== task.title ? attempt(updateTask(wid, task.id, { title }, `renamed this to ${quote(title)}`)) : undefined;
  }, "the title");
  return (
    <div className="pt-4 pb-3">
      <GrowingText aria-label="Task title" value={draft.text} maxLength={300} onChange={(e) => draft.change(e.target.value.replace(/\n/g, " "))} onBlur={draft.flush}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); }
          if (e.key === "Escape" && draft.text !== task.title) { e.stopPropagation(); draft.reset(); }
        }}
        className="-mx-2 w-[calc(100%+1rem)] rounded-lg bg-transparent px-2 py-1 font-display text-2xl leading-tight font-semibold outline-none hover:bg-sunken focus:bg-surface focus:ring-2 focus:ring-brand/40" />
      <ConflictNote draft={draft} what="the title" />
    </div>
  );
}

const Row = ({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) => (
  <div className={cn("grid min-h-9 grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2", wide && "sm:col-span-2")}>
    <span className="text-[13px] text-ink-3">{label}</span><div className="min-w-0">{children}</div>
  </div>
);

export function Fields({ task, onStatus }: { task: Task; onStatus: (t: Task, s: Status) => void }) {
  const { wid, person, statusOf, statusesOf, isDone } = useWorkspace();
  const save = (patch: Parameters<typeof updateTask>[2], activity: string) => void attempt(updateTask(wid, task.id, patch, activity));
  const backwards = !!task.startDate && !!task.dueDate && task.startDate > task.dueDate;
  const only = task.assigneeIds.length === 1 ? person(task.assigneeIds[0]) : null;
  return (
    <div className="grid grid-cols-1 gap-x-6 pb-3 sm:grid-cols-2">
      <Row label="Status"><StatusPicker value={statusOf(task)} statuses={statusesOf(task.spaceId)} onChange={(s) => onStatus(task, s)} /></Row>
      <Row label="Assignees">
        <PeoplePicker value={task.assigneeIds} onToggle={(id, name) => void attempt(toggleAssignee(wid, task, id, name))}>
          {only ? <><Avatar person={only} size="xs" /><span className="truncate">{only.name}</span></> : undefined}
        </PeoplePicker>
      </Row>
      <Row label="Priority"><PriorityPicker value={task.priority} onChange={(p) => p !== task.priority && save({ priority: p }, p ? `changed priority to ${priorityOf(p)!.label}` : "cleared the priority")} /></Row>
      <Row label="Estimate"><EstimateField task={task} /></Row>
      <Row label="Start date"><DatePicker label="Start date" value={task.startDate} onChange={(d) => d !== task.startDate && save({ startDate: d }, d ? `set the start date to ${exactDay(d)}` : "cleared the start date")} /></Row>
      <Row label="Due date"><DatePicker value={task.dueDate} overdue={!!task.dueDate && task.dueDate < today() && !isDone(task)} onChange={(d) => d !== task.dueDate && save({ dueDate: d }, d ? `set the due date to ${exactDay(d)}` : "cleared the due date")} /></Row>
      {backwards && <p role="status" className="my-1 flex items-center gap-2 rounded-lg bg-sun-soft px-3 py-1.5 text-[13px] text-sun-ink sm:col-span-2"><AlertTriangle className="size-4 shrink-0" aria-hidden />The start date is after the due date.</p>}
      {!task.parentId && <Row label="Repeats" wide><RepeatField task={task} /></Row>}
      <Row label="Tags" wide><TagsField task={task} /></Row>
    </div>
  );
}

function EstimateField({ task }: { task: Task }) {
  const { wid } = useWorkspace();
  const [bad, setBad] = useState(false);
  const draft = useDraft(task.estimateMinutes ? minutesLabel(task.estimateMinutes) : "", (next) => {
    const minutes = next.trim() ? parseDuration(next, 999 * 60) : null;
    if (next.trim() && !minutes) { setBad(true); return false; }
    if (minutes === task.estimateMinutes) return;
    return attempt(updateTask(wid, task.id, { estimateMinutes: minutes }, minutes ? `set the estimate to ${minutesLabel(minutes)}` : "cleared the estimate"));
  }, "the estimate");
  return (
    <>
      <input aria-label="Estimate" placeholder="None" value={draft.text} aria-invalid={bad || undefined} aria-describedby={bad ? "estimate-note" : undefined}
        onChange={(e) => { setBad(false); draft.change(e.target.value); }} onBlur={draft.flush}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape" && (bad || draft.text !== "")) { e.stopPropagation(); setBad(false); draft.reset(); e.currentTarget.blur(); }
        }}
        className={cn("h-7 w-28 rounded-md bg-transparent px-1.5 text-[13px] text-ink-2 outline-none hover:bg-sunken focus:ring-2 focus:ring-brand/40", bad && "ring-1 ring-danger")} />
      {bad && <p id="estimate-note" role="alert" className="pb-1 text-xs text-danger">Write a time such as 45m or 1h 30m.</p>}
      <ConflictNote draft={draft} what="the estimate" />
    </>
  );
}

function TagsField({ task }: { task: Task }) {
  const { wid, tasks } = useWorkspace();
  const save = (tags: string[], activity: string) => void attempt(updateTask(wid, task.id, { tags }, activity));
  const add = (raw: string) => {
    const tag = raw.replace(/^#+/, "").replace(/\s+/g, " ").trim();
    if (tag && !task.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) save([...task.tags, tag], `added the tag ${tag}`);
  };
  const known = new Map<string, string>();
  tasks.forEach((t) => t.tags.forEach((x) => { if (!known.has(x.toLowerCase())) known.set(x.toLowerCase(), x); }));
  const free = [...known.values()].filter((x) => !task.tags.some((t) => t.toLowerCase() === x.toLowerCase())).sort((a, b) => a.localeCompare(b));
  return (
    <div className="flex flex-wrap items-center gap-1">
      {task.tags.map((t) => (
        <span key={t} className="inline-flex h-6 max-w-full items-center gap-0.5 rounded-md bg-brand-soft pr-0.5 pl-2 text-[13px] text-brand-ink">
          <span className="truncate">{t}</span>
          <button type="button" aria-label={`Remove tag ${t}`} className="tap inline-flex size-5 shrink-0 items-center justify-center rounded hover:bg-surface" onClick={() => save(task.tags.filter((x) => x !== t), `removed the tag ${t}`)}><X className="size-3" aria-hidden /></button>
        </span>
      ))}
      <Popover label="Add a tag" className="w-60" trigger={(p) => (
        <button type="button" {...p} aria-label="Add a tag" className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[13px] text-ink-3 hover:bg-sunken"><Plus className="size-3.5" aria-hidden />{!task.tags.length && "Add a tag"}</button>
      )}>
        <TagPicker options={free} known={[...known.keys()]} onAdd={add} />
      </Popover>
    </div>
  );
}
function TagPicker({ options, known, onAdd }: { options: string[]; known: string[]; onAdd: (t: string) => void }) {
  const [q, setQ] = useState("");
  const text = q.replace(/^#+/, "").trim();
  const found = options.filter((o) => o.toLowerCase().includes(text.toLowerCase())).slice(0, 8);
  const pick = (t: string) => { onAdd(t); setQ(""); };
  return (
    <>
      <input data-autofocus value={q} maxLength={40} aria-label="Tag name" placeholder="Type a tag, then Enter" onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && text) { e.preventDefault(); pick(options.find((o) => o.toLowerCase() === text.toLowerCase()) ?? text); } }}
        className="w-full border-b border-line bg-transparent px-2.5 pt-1 pb-2 text-sm outline-none" />
      {found.length > 0 && <MenuLabel>Used on other tasks</MenuLabel>}
      {found.map((t) => <MenuItem key={t} keepOpen onSelect={() => pick(t)}>{t}</MenuItem>)}
      {text && !known.includes(text.toLowerCase()) && <MenuItem icon={Plus} keepOpen onSelect={() => pick(text)}>Create “{text}”</MenuItem>}
      {!found.length && !text && <p className="px-2.5 py-2 text-[13px] text-ink-3">No other tags yet. Type one to create it.</p>}
    </>
  );
}
