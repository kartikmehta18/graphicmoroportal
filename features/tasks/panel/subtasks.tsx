"use client";
import { useState } from "react";
import { DatePicker, PeoplePicker, StatusDot } from "@/components/pickers";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { createTask, logActivity, toggleAssignee, updateTask } from "@/lib/data/tasks";
import { today } from "@/lib/dates";
import { openTask } from "@/lib/nav";
import type { Status, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { exactDay, quote } from "./helpers";
import { AddButton, AddRow, Section } from "./parts";

export const Progress = ({ done, total }: { done: number; total: number }) => (
  <div aria-hidden className="mt-1 mb-1.5 h-1 overflow-hidden rounded-full bg-sunken"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${(done / total) * 100}%` }} /></div>
);

export function Subtasks({ task, onStatus }: { task: Task; onStatus: (t: Task, s: Status) => void }) {
  const { wid, tasks, isDone, statusOf, statusesOf } = useWorkspace();
  const [adding, setAdding] = useState(false);
  const subs = tasks.filter((t) => t.parentId === task.id);
  const done = subs.filter(isDone).length;
  const statuses = statusesOf(task.spaceId);
  const first = statuses.find((s) => s.kind !== "done") ?? statuses[0];
  const finished = statuses.find((s) => s.kind === "done");
  const add = (title: string) => {
    if (!first) return;
    void attempt(createTask(wid, { listId: task.listId, spaceId: task.spaceId, parentId: task.id, title, statusId: first.id }).then(() => logActivity(wid, task.id, `added the subtask ${quote(title)}`)));
  };
  return (
    <Section title="Subtasks" note={subs.length ? `${done} of ${subs.length} done` : undefined} action={<AddButton label="Add subtask" open={adding} onClick={() => setAdding((a) => !a)} />}>
      {subs.length > 0 && <Progress done={done} total={subs.length} />}
      <ul>
        {subs.map((t) => {
          const on = isDone(t);
          const next = on ? first : finished;
          return (
            <li key={t.id} className="-mx-1.5 flex min-h-9 items-center gap-1 rounded-lg px-1.5 hover:bg-sunken">
              <button type="button" role="checkbox" aria-checked={on} aria-label={`${t.title} is done`} title={statusOf(t).name} disabled={!next} onClick={() => next && onStatus(t, next)} className="inline-flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-surface disabled:opacity-60">
                <StatusDot status={statusOf(t)} />
              </button>
              <button type="button" onClick={() => openTask(t.id)} className={cn("min-w-0 flex-1 truncate py-1.5 text-left text-sm hover:underline", on && "text-ink-3 line-through")}>{t.title}</button>
              <DatePicker compact value={t.dueDate} overdue={!!t.dueDate && t.dueDate < today() && !on} onChange={(d) => void attempt(updateTask(wid, t.id, { dueDate: d }, d ? `set the due date to ${exactDay(d)}` : "cleared the due date"))} />
              <PeoplePicker value={t.assigneeIds} onToggle={(id, name) => void attempt(toggleAssignee(wid, t, id, name))} />
            </li>
          );
        })}
      </ul>
      {adding && <AddRow label="Subtask title" placeholder="Name the subtask, then press Enter" onAdd={add} onClose={() => setAdding(false)} />}
    </Section>
  );
}
