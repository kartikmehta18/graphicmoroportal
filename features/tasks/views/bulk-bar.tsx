"use client";
import { useState } from "react";
import { ArrowRightLeft, CircleDot, Flag, Trash2, UserPlus, X } from "lucide-react";
import { DatePicker, PeoplePicker, StatusDot } from "@/components/pickers";
import { Button, IconButton } from "@/components/ui/controls";
import { ConfirmDialog, Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { PRIORITIES } from "@/lib/constants";
import { deleteTask, moveTask, setStatus, toggleAssignee } from "@/lib/data/tasks";
import type { Priority, Task, TaskList } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { firstOpen, saveDue, savePriority } from "./model";

const plural = (n: number) => `${n} task${n === 1 ? "" : "s"}`;

export function BulkBar({ tasks, all, subsOf, onSelect }: { tasks: Task[]; all: Task[]; subsOf: (id: string) => Task[]; onSelect: (ids: string[]) => void }) {
  const { wid, spaces, lists, statusesOf, mayDeleteTask } = useWorkspace();
  const [asking, setAsking] = useState(false);
  const run = async (what: string, work: (t: Task) => Promise<unknown>) => {
    const ok = await attempt(Promise.all(tasks.map(work)).then(() => true), "Some tasks did not save. Check your connection and try again.");
    if (ok) toast(what);
    return ok;
  };
  const setPriority = (p: Priority | null) => void run(`Priority changed on ${plural(tasks.length)}`, (t) => savePriority(wid, t, p));
  const toggle = (id: string, name: string) => {
    const on = !tasks.every((t) => t.assigneeIds.includes(id));
    void run(`${on ? "Assigned" : "Unassigned"} ${name}`, async (t) => { if (t.assigneeIds.includes(id) !== on) await toggleAssignee(wid, t, id, name); });
  };
  const move = async (l: TaskList) => {
    const statusId = firstOpen(statusesOf(l.spaceId))?.id;
    if (await run(`Moved ${plural(tasks.length)} to ${l.name}`, (t) => moveTask(wid, t, { listId: l.id, spaceId: l.spaceId, ...(l.spaceId !== t.spaceId ? { statusId } : {}) }))) onSelect([]);
  };
  const mine = tasks.filter(mayDeleteTask);
  const others = tasks.length - mine.length;
  const everyone = tasks[0].assigneeIds.filter((id) => tasks.every((t) => t.assigneeIds.includes(id)));
  const due = tasks.every((t) => t.dueDate === tasks[0].dueDate) ? tasks[0].dueDate : null;
  return (
    <div role="toolbar" aria-label="Edit selected tasks" className="flex shrink-0 flex-wrap items-center gap-1 border-t border-line-strong bg-surface px-3 py-2 sm:px-6">
      <span className="mr-1 text-sm font-semibold tabular-nums" aria-live="polite">{tasks.length} selected</span>
      {tasks.length < all.length && <Button size="sm" variant="ghost" onClick={() => onSelect(all.map((t) => t.id))}>Select all {all.length}</Button>}
      <Menu label="Status" trigger={(p) => <Button size="sm" variant="ghost" icon={CircleDot} {...p}>Status</Button>}>
        {statusesOf(tasks[0].spaceId).map((s) => <MenuItem key={s.id} before={<StatusDot status={s} />} onSelect={() => void run(`Moved ${plural(tasks.length)} to ${s.name}`, (t) => setStatus(wid, t, s))}>{s.name}</MenuItem>)}
      </Menu>
      <PeoplePicker value={everyone} onToggle={toggle}><UserPlus className="size-4" aria-hidden /><span className="font-medium">Assign</span></PeoplePicker>
      <Menu label="Priority" trigger={(p) => <Button size="sm" variant="ghost" icon={Flag} {...p}>Priority</Button>}>
        {PRIORITIES.map((p) => <MenuItem key={p.id} before={<Flag className="size-3.5" style={{ color: p.color, fill: p.color }} aria-hidden />} onSelect={() => setPriority(p.id)}>{p.label}</MenuItem>)}
        <MenuSeparator /><MenuItem onSelect={() => setPriority(null)}>No priority</MenuItem>
      </Menu>
      <span className="inline-flex items-center pl-1.5 text-[13px] font-medium text-ink-2">Due<DatePicker compact value={due} onChange={(d) => void run(`Due date ${d ? "changed" : "removed"} on ${plural(tasks.length)}`, (t) => saveDue(wid, t, d))} /></span>
      <Menu label="Move to list" className="w-60" trigger={(p) => <Button size="sm" variant="ghost" icon={ArrowRightLeft} {...p}>Move</Button>}>
        {spaces.map((s) => (
          <div key={s.id}>
            <MenuLabel>{s.name}</MenuLabel>
            {lists.filter((l) => l.spaceId === s.id).map((l) => <MenuItem key={l.id} disabled={tasks.every((t) => t.listId === l.id)} onSelect={() => void move(l)}>{l.name}</MenuItem>)}
          </div>
        ))}
        <p className="max-w-60 px-2.5 py-1.5 text-xs text-ink-3">Moving to another space puts tasks in its first status.</p>
      </Menu>
      {mine.length > 0 && <Button size="sm" variant="ghost" icon={Trash2} className="text-danger! hover:bg-danger-soft!" onClick={() => setAsking(true)}>Delete</Button>}
      <IconButton icon={X} label="Clear selection" className="ml-auto" onClick={() => onSelect([])} />
      {asking && mine.length > 0 && (
        <ConfirmDialog title={`Delete ${plural(mine.length)}?`} confirmLabel={`Delete ${plural(mine.length)}`} onClose={() => setAsking(false)}
          onConfirm={async () => { const n = mine.length; await Promise.all(mine.map((t) => deleteTask(wid, t.id))); onSelect([]); toast(`Deleted ${plural(n)}`); }}>
          {(() => {
            const subs = mine.flatMap((t) => subsOf(t.id)).length;
            const extra = `${subs} subtask${subs === 1 ? "" : "s"}`;
            if (!others) return `This removes ${subs ? `them and ${extra}` : "them"} for everyone. It can’t be undone.`;
            const stay = others === 1 ? "One of the selected tasks was made by someone else and will stay." : `${others} of the selected tasks were made by other people and will stay.`;
            return `${stay} Only yours ${mine.length + subs === 1 ? "is" : "are"} removed${subs ? `, with ${extra}` : ""}. It can’t be undone.`;
          })()}
        </ConfirmDialog>
      )}
    </div>
  );
}
