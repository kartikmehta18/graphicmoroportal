"use client";
import { useState } from "react";
import { Check, ListChecks, ListTree, MessageSquare, Plus } from "lucide-react";
import { DatePicker } from "@/components/pickers";
import { Select } from "@/components/ui/controls";
import { RepeatMark } from "@/features/recurrence/repeat-field";
import { cn } from "@/lib/cn";
import type { Day, Task, TaskList } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

export function Tags({ tags, max = 2 }: { tags: string[]; max?: number }) {
  if (!tags.length) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1" title={tags.join(", ")}>
      {tags.slice(0, max).map((t) => <span key={t} className="max-w-24 truncate rounded bg-sunken px-1.5 text-xs leading-5 text-ink-2">{t}</span>)}
      {tags.length > max && <span className="text-xs text-ink-3">+{tags.length - max}</span>}
    </span>
  );
}
/** Comments, checklist and subtask counts. Nothing is shown for zero. */
export function Counts({ task, subs }: { task: Task; subs?: Task[] }) {
  const { isDone } = useWorkspace();
  const checked = task.checklist.filter((c) => c.done).length;
  const item = "inline-flex shrink-0 items-center gap-1 text-xs tabular-nums text-ink-3";
  return (
    <>
      {!!subs?.length && <span className={item} title="Subtasks done"><ListTree className="size-3.5" aria-hidden /><span className="sr-only">Subtasks done:</span>{subs.filter(isDone).length}/{subs.length}</span>}
      {!!task.checklist.length && <span className={item} title="Checklist items done"><ListChecks className="size-3.5" aria-hidden /><span className="sr-only">Checklist done:</span>{checked}/{task.checklist.length}</span>}
      {task.commentCount > 0 && <span className={item} title="Comments"><MessageSquare className="size-3.5" aria-hidden /><span className="sr-only">Comments:</span>{task.commentCount}</span>}
    </>
  );
}
/** Due date picker that turns red when late; the picker's own text color wins over its overdue class. */
export function DueCell({ task, overdue, onChange }: { task: Task; overdue: boolean; onChange: (d: Day | null) => void }) {
  return <span className="inline-flex items-center"><DatePicker compact value={task.dueDate} overdue={overdue} onChange={onChange} /><RepeatMark task={task} /></span>;
}
export function DoneBox({ done, title, onToggle }: { done: boolean; title: string; onToggle: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={`Complete ${title}`} onClick={onToggle}
      className={cn("group/box tap flex size-5 shrink-0 items-center justify-center rounded-md border-[1.5px] transition-colors", done ? "border-brand bg-brand text-on-brand" : "border-line-strong hover:border-brand")}>
      <Check className={cn("size-3.5", !done && "text-brand opacity-0 group-hover/box:opacity-100")} aria-hidden />
    </button>
  );
}

/** "Add task" that turns into a text box. Enter adds and stays open for the next one. */
export function InlineAdd({ onAdd, lists, label = "Add task", placeholder = "Task title", className }: {
  onAdd: (title: string, listId: string) => Promise<unknown>; lists: TaskList[]; label?: string; placeholder?: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [listId, setListId] = useState(lists[0]?.id ?? "");
  const target = lists.some((l) => l.id === listId) ? listId : (lists[0]?.id ?? "");
  const save = async () => {
    const text = title.trim();
    if (!text) return;
    setTitle("");
    if (!(await onAdd(text, target))) setTitle((now) => now || text);
  };
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className={cn("flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] text-ink-3 hover:bg-sunken hover:text-ink", className)}><Plus className="size-4" aria-hidden />{label}</button>;
  }
  return (
    <form className={cn("flex flex-wrap items-center gap-1.5", className)} onSubmit={(e) => { e.preventDefault(); void save(); }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setTitle(""); setOpen(false); } }}
      onBlur={(e) => { if (!title.trim() && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <input autoFocus value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} aria-label={label} placeholder={placeholder}
        className="h-8 min-w-32 flex-1 rounded-md border border-line-strong bg-surface px-2 text-[13px] outline-none focus:border-brand" />
      {lists.length > 1 && <Select aria-label="List for the new task" value={target} onChange={(e) => setListId(e.target.value)} className="h-8! w-32! text-[13px]!">{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>}
      <button type="submit" disabled={!title.trim()} className="h-8 rounded-md bg-brand px-2.5 text-[13px] font-medium text-on-brand hover:bg-brand-hover disabled:opacity-50">Add</button>
    </form>
  );
}
