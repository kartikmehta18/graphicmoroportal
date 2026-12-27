"use client";
import { useState } from "react";
import { LayoutTemplate, X } from "lucide-react";
import { DatePicker, PeoplePicker, PriorityPicker, StatusPicker } from "@/components/pickers";
import { Button, EmptyState, ErrorNote, IconButton, Select } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { toast } from "@/components/ui/toast";
import { sizeOf, type TemplateContent } from "@/features/templates/model";
import { TemplatePicker } from "@/features/templates/template-picker";
import { createTask } from "@/lib/data/tasks";
import { addTemplateTasks } from "@/lib/data/templates";
import { shiftDay, today } from "@/lib/dates";
import { openTask } from "@/lib/nav";
import { firstStatus } from "@/lib/recurrence";
import type { Day, Priority } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import type { NewTaskDefaults } from "./shell-context";

export function NewTaskDialog({ defaults, onClose }: { defaults: NewTaskDefaults; onClose: () => void }) {
  const { wid, lists, spaces, statusesOf } = useWorkspace();
  const [picked, setListId] = useState(defaults.listId ?? "");
  // Opened right after the page, the lists may still be on their way.
  const listId = picked || (lists[0]?.id ?? "");
  const [title, setTitle] = useState(defaults.title ?? "");
  const [description, setDescription] = useState(defaults.description ?? "");
  const [statusId, setStatusId] = useState(defaults.statusId ?? "");
  const [priority, setPriority] = useState<Priority | null>(null);
  const [assigneeIds, setAssignees] = useState<string[]>(defaults.assigneeIds ?? []);
  const [dueDate, setDue] = useState<Day | null>(defaults.dueDate ?? null);
  const [template, setTemplate] = useState<TemplateContent | null>(null);
  const [browsing, setBrowsing] = useState(false);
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
      const values = { title: title.trim(), description, statusId: status.id, priority, assigneeIds, dueDate, completedAt: status.kind === "done" ? Date.now() : null };
      const place = { listId, spaceId: list.spaceId };
      const id = template
        ? (await addTemplateTasks(wid, { ...place, statusId: firstStatus(statuses).id }, template.tasks.slice(0, 1), today(), values))[0]
        : await createTask(wid, { ...place, ...values });
      onClose();
      toast("Task created", { action: { label: "Open", run: () => openTask(id) } });
    } catch (e) { console.error(e); setError(true); setBusy(false); }
  };
  const fill = (t: TemplateContent) => {
    const x = t.tasks[0];
    setTemplate(t);
    setTitle(title.trim() ? title : x.title);
    setDescription(description.trim() ? description : x.description);
    setPriority(priority ?? x.priority);
    setDue(dueDate ?? (x.dueInDays === null ? null : shiftDay(today(), x.dueInDays)));
    setBrowsing(false);
  };
  if (browsing) return <Dialog title="Task templates" width="max-w-xl" onClose={() => setBrowsing(false)} footer={<Button onClick={() => setBrowsing(false)}>Back</Button>}><TemplatePicker kind="task" onPick={fill} /></Dialog>;
  return (
    <Dialog title="New task" width="max-w-xl" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {error && <ErrorNote>The task was not saved. Check your connection and try again.</ErrorNote>}
        <input data-autofocus value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} aria-label="Task title" placeholder="What needs doing?" className="w-full bg-transparent font-display text-xl font-semibold outline-none" />
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Description" placeholder="Add details (optional)" rows={4} className="w-full resize-y bg-transparent text-sm outline-none" />
        {template && (
          <div className="flex items-center gap-2 rounded-lg bg-sunken py-1 pr-1 pl-3 text-[13px] text-ink-2">
            <span className="min-w-0 flex-1">From the template {template.name}: {sizeOf(template)}. Subtasks and checklist are added with the task.</span>
            <IconButton icon={X} label="Do not use the template" onClick={() => setTemplate(null)} />
          </div>
        )}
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
          <span className="ml-auto flex items-center gap-2">
            {!template && <Button variant="ghost" icon={LayoutTemplate} onClick={() => setBrowsing(true)}>Use a template</Button>}
            <Button type="submit" variant="primary" busy={busy} disabled={!title.trim()}>Create task</Button>
          </span>
        </div>
      </form>
    </Dialog>
  );
}
