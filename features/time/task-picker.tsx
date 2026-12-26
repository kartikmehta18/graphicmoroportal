"use client";
import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { MenuItem, Popover } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/workspace-context";

export function TaskPicker({ value, onChange, className }: { value: string | null; onChange: (id: string | null) => void; className?: string }) {
  const { tasks, statusOf } = useWorkspace();
  const task = tasks.find((t) => t.id === value);
  const label = task?.title ?? (value ? "Deleted task" : "No task");
  return (
    <Popover label="Task" className="w-80" wrapperClassName={className} trigger={(p) => (
      <button type="button" {...p} aria-label={`Task: ${label}`} className="flex h-9 w-full min-w-0 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-left text-sm hover:bg-sunken">
        {task && <StatusDot status={statusOf(task)} />}<span className={cn("min-w-0 flex-1 truncate", !value && "text-ink-3")}>{label}</span><ChevronDown className="size-4 shrink-0 text-ink-3" aria-hidden />
      </button>
    )}>
      <Options value={value} onChange={onChange} />
    </Popover>
  );
}
function Options({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const { tasks, uid, isDone, statusOf } = useWorkspace();
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  // Your open tasks first, finished ones last.
  const rank = (t: (typeof tasks)[number]) => (isDone(t) ? 2 : t.assigneeIds.includes(uid) ? 0 : 1);
  const found = tasks.filter((t) => words.every((w) => t.title.toLowerCase().includes(w))).sort((a, b) => rank(a) - rank(b) || b.updatedAt - a.updatedAt);
  return (
    <>
      <label className="flex items-center gap-2 border-b border-line px-2.5 pt-1 pb-2">
        <Search className="size-4 text-ink-3" aria-hidden />
        <input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a task" aria-label="Find a task" className="w-full bg-transparent text-sm outline-none" />
      </label>
      <div className="pt-1">
        {!words.length && <MenuItem selected={!value} onSelect={() => onChange(null)}>No task</MenuItem>}
        {found.slice(0, 30).map((t) => <MenuItem key={t.id} before={<StatusDot status={statusOf(t)} />} selected={t.id === value} onSelect={() => onChange(t.id)}>{t.title}</MenuItem>)}
        {!found.length && <p className="p-3 text-center text-sm text-ink-3">{words.length ? `No task matches “${q}”.` : "There are no tasks yet."}</p>}
        {found.length > 30 && <p className="px-2.5 py-1.5 text-xs text-ink-3">{found.length - 30} more. Type to narrow it down.</p>}
      </div>
    </>
  );
}
