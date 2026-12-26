"use client";
import { useState } from "react";
import { DatePicker, PeoplePicker, PriorityPicker, StatusPicker } from "@/components/pickers";
import { Button, EmptyState, ErrorNote, Select } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { toast } from "@/components/ui/toast";
import { createTask } from "@/lib/data/tasks";
import { openTask } from "@/lib/nav";
import type { Day, Priority } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import type { NewTaskDefaults } from "./shell-context";

export function NewTaskDialog({ defaults, onClose }: { defaults: NewTaskDefaults; onClose: () => void }) {
  const { wid, lists, spaces, statusesOf } = useWorkspace();
  const [listId, setListId] = useState(defaults.listId ?? lists[0]?.id ?? "");
  const [title, setTitle] = useState(defaults.title ?? "");
  const [description, setDescription] = useState(defaults.description ?? "");
  const [statusId, setStatusId] = useState(defaults.statusId ?? "");
  const [priority, setPriority] = useState<Priority | null>(null);
  const [assigneeIds, setAssignees] = useState<string[]>(defaults.assigneeIds ?? []);
  const [dueDate, setDue] = useState<Day | null>(defaults.dueDate ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const list = lists.find((l) => l.id === listId);
  if (!list) return <Dialog title="New task" onClose={onClose}><EmptyState title="Create a list first">Tasks live in lists. Add a space or list from the sidebar, then come back.</EmptyState></Dialog>;
  const statuses = statusesOf(list.spaceId);
  const status = statuses.find((s) => s.id === statusId) ?? statuses.find((s) => s.kind === "open") ?? statuses[0];

  const save = async () => {
    if (!title.trim() || !status) return;
    setBusy(true);
    try {
      const id = await createTask(wid, { listId, spaceId: list.spaceId, title, description, statusId: status.id, priority, assigneeIds, dueDate, completedAt: status.kind === "done" ? Date.now() : null });
      onClose();
      toast("Task created", { action: { label: "Open", run: () => openTask(id) } });
    } catch (e) { console.error(e); setError(true); setBusy(false); }
  };
  return (
    <Dialog title="New task" width="max-w-xl" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {error && <ErrorNote>The task was not saved. Check your connection and try again.</ErrorNote>}
        <input data-autofocus value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} aria-label="Task title" placeholder="What needs doing?" className="w-full bg-transparent font-display text-xl font-semibold outline-none" />
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Description" placeholder="Add details (optional)" rows={4} className="w-full resize-y bg-transparent text-sm outline-none" />
        <div className="flex flex-wrap items-center gap-1 border-t border-line pt-3">
          {status && <StatusPicker value={status} statuses={statuses} onChange={(s) => setStatusId(s.id)} />}
          <PriorityPicker value={priority} onChange={setPriority} />
          <DatePicker value={dueDate} onChange={setDue} />
          <PeoplePicker value={assigneeIds} onToggle={(id) => setAssignees((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Select aria-label="List" value={listId} onChange={(e) => setListId(e.target.value)} className="max-w-60">
            {spaces.map((s) => <optgroup key={s.id} label={s.name}>{lists.filter((l) => l.spaceId === s.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}
          </Select>
          <Button type="submit" variant="primary" busy={busy} disabled={!title.trim()}>Create task</Button>
        </div>
      </form>
    </Dialog>
  );
}
