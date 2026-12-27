"use client";
import { useState } from "react";
import { Copy, FolderInput, LayoutTemplate, Link2, MoreHorizontal, Trash2 } from "lucide-react";
import { Button, IconButton, Select } from "@/components/ui/controls";
import { ConfirmDialog, Dialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { shortId } from "@/lib/data/core";
import { createTask, deleteTask, logActivity, moveTask, taskHref, updateTask } from "@/lib/data/tasks";
import { SaveTemplateDialog } from "@/features/templates/save-template-dialog";
import { closeTask, openTask, useHref } from "@/lib/nav";
import type { Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

export function TaskMenu({ task }: { task: Task }) {
  const { wid, tasks, isDone, statusesOf, mayDeleteTask } = useWorkspace();
  const href = useHref();
  const [dialog, setDialog] = useState<"move" | "delete" | "template" | null>(null);
  const subs = tasks.filter((t) => t.parentId === task.id);

  const copyLink = async () => {
    const url = window.location.origin + href(taskHref(task));
    if (await attempt((async () => { await navigator.clipboard.writeText(url); return true; })(), "The link was not copied. Copy it from the address bar instead.")) toast("Link copied");
  };
  const copyOf = async (t: Task, parentId: string | null, title: string) => {
    const statuses = statusesOf(t.spaceId);
    const statusId = isDone(t) ? (statuses.find((s) => s.kind !== "done") ?? statuses[0]).id : t.statusId;
    const id = await createTask(wid, {
      listId: t.listId, spaceId: t.spaceId, statusId, parentId, title, description: t.description, priority: t.priority,
      assigneeIds: t.assigneeIds, tags: t.tags, startDate: t.startDate, dueDate: t.dueDate, estimateMinutes: t.estimateMinutes, custom: t.custom,
    });
    if (t.checklist.length || t.links.length) await updateTask(wid, id, { checklist: t.checklist.map((i) => ({ ...i, id: shortId(), done: false })), links: t.links });
    return id;
  };
  const duplicate = async () => {
    const id = await attempt((async () => {
      const made = await copyOf(task, task.parentId, `${task.title.slice(0, 292)} (copy)`);
      for (const s of subs) await copyOf(s, made, s.title);
      return made;
    })(), "The copy was not finished. Check your connection and try again.");
    if (id) toast("Task duplicated", { action: { label: "Open", run: () => openTask(id) } });
  };
  // The panel closes first, so it does not flash "this task was deleted" at the person deleting it.
  const remove = () => {
    if (task.parentId) openTask(task.parentId); else closeTask();
    void attempt(deleteTask(wid, task.id).then(() => toast("Task deleted")), "The task was not deleted. Check your connection and try again.");
  };
  return (
    <>
      <Menu label="Task options" align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label="Task options" {...p} />}>
        <MenuItem icon={Link2} onSelect={() => void copyLink()}>Copy link</MenuItem>
        <MenuItem icon={Copy} onSelect={() => void duplicate()}>Duplicate</MenuItem>
        {!task.parentId && <MenuItem icon={FolderInput} onSelect={() => setDialog("move")}>Move to another list</MenuItem>}
        {!task.parentId && <MenuItem icon={LayoutTemplate} onSelect={() => setDialog("template")}>Save as template</MenuItem>}
        {mayDeleteTask(task) && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setDialog("delete")}>Delete task</MenuItem></>}
      </Menu>
      {dialog === "move" && <MoveDialog task={task} hasSubtasks={subs.length > 0} onClose={() => setDialog(null)} />}
      {dialog === "template" && <SaveTemplateDialog kind="task" name={task.title} tasks={[task]} onClose={() => setDialog(null)} />}
      {dialog === "delete" && (
        <ConfirmDialog title="Delete this task?" confirmLabel="Delete task" onConfirm={remove} onClose={() => setDialog(null)}>
          “{task.title}”{subs.length ? `, its ${subs.length === 1 ? "subtask" : `${subs.length} subtasks`}` : ""} and the comments go for everyone. This cannot be undone.
        </ConfirmDialog>
      )}
    </>
  );
}
function MoveDialog({ task, hasSubtasks, onClose }: { task: Task; hasSubtasks: boolean; onClose: () => void }) {
  const { wid, spaces, folders, lists, statusesOf } = useWorkspace();
  const [listId, setListId] = useState(task.listId);
  const [busy, setBusy] = useState(false);
  const target = lists.find((l) => l.id === listId);
  const first = target && target.spaceId !== task.spaceId ? statusesOf(target.spaceId)[0] : undefined;
  const move = async () => {
    if (!target) return;
    setBusy(true);
    const ok = await attempt((async () => {
      await moveTask(wid, task, { listId: target.id, spaceId: target.spaceId, ...(first ? { statusId: first.id } : {}) });
      await logActivity(wid, task.id, `moved this to the list ${target.name}`);
      return true;
    })());
    setBusy(false);
    if (ok) { onClose(); toast(`Moved to ${target.name}`); }
  };
  return (
    <Dialog title="Move to another list" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} disabled={!target || target.id === task.listId} onClick={() => void move()}>Move task</Button></>}>
      <Select aria-label="List" value={listId} onChange={(e) => setListId(e.target.value)}>
        {!target && <option value={listId}>Choose a list</option>}
        {spaces.map((s) => (
          <optgroup key={s.id} label={s.name}>
            {lists.filter((l) => l.spaceId === s.id).map((l) => { const f = folders.find((x) => x.id === l.folderId); return <option key={l.id} value={l.id}>{f ? `${f.name} / ${l.name}` : l.name}</option>; })}
          </optgroup>
        ))}
      </Select>
      {first && <p role="status" className="mt-3 text-sm text-ink-2">That list is in another space with its own statuses, so {hasSubtasks ? "the task and its subtasks go" : "the task goes"} back to “{first.name}”.</p>}
    </Dialog>
  );
}
