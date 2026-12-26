"use client";
import { useState } from "react";
import { Button, Field, Input, Select } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { createTask } from "@/lib/data/tasks";
import { useWorkspace } from "@/lib/workspace-context";

/** A small new-task form that hands back the id, so the board can show the task's card. */
export function MakeTask({ text, onDone, onClose }: { text: string; onDone: (taskId: string) => void; onClose: () => void }) {
  const { wid, spaces, lists, statusesOf } = useWorkspace();
  const [first, ...rest] = text.trim().split("\n");
  const [title, setTitle] = useState(first.slice(0, 300));
  const [listId, setList] = useState(lists[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const list = lists.find((l) => l.id === listId);
  const save = async () => {
    if (!list || !title.trim()) return;
    setBusy(true);
    const statuses = statusesOf(list.spaceId);
    const status = statuses.find((s) => s.kind === "open") ?? statuses[0];
    const more = [first.slice(300), ...rest].join("\n").trim();
    const id = await attempt(createTask(wid, { listId, spaceId: list.spaceId, title, description: more, statusId: status?.id ?? "" }), "The task was not created. Check your connection and try again.");
    if (id) onDone(id);
    else setBusy(false);
  };
  return (
    <Dialog title={text.trim() ? "Turn into a task" : "New task"} onClose={onClose}>
      {!lists.length ? <p className="text-sm text-ink-2">Tasks live in lists. Add a space or list from the sidebar, then come back.</p> : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Field label="Task title" hint={rest.join("").trim() ? "The other lines go into the description." : undefined}>{(p) => <Input {...p} data-autofocus maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
          <Field label="List">{(p) => <Select {...p} value={listId} onChange={(e) => setList(e.target.value)}>{spaces.map((s) => <optgroup key={s.id} label={s.name}>{lists.filter((l) => l.spaceId === s.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}</Select>}</Field>
          <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={!title.trim()}>Create task</Button></div>
        </form>
      )}
    </Dialog>
  );
}

const KEYS: [string, [string, string][]][] = [
  ["Tools", [["V", "Select"], ["H, or hold Space", "Move the board"], ["N", "Sticky note"], ["T", "Text"], ["R, O, D", "Rectangle, ellipse, diamond"], ["A", "Arrow: drag from one item to another"], ["P", "Pen"], ["K", "Put a task on the board"]]],
  ["Selected items", [["Enter", "Edit the text, or open the task"], ["Arrow keys", "Nudge by 5, or by 25 with Shift"], ["Ctrl+D", "Duplicate"], ["Ctrl+C, X, V", "Copy, cut, paste"], ["] and [", "Bring to front, send to back"], ["Delete", "Delete"], ["Escape", "Clear the selection"], ["Ctrl+A", "Select everything"]]],
  ["Board", [["Ctrl+Z, Ctrl+Shift+Z", "Undo and redo your own changes"], ["Ctrl+scroll, + and -", "Zoom"], ["0", "Zoom to 100%"], ["1", "Show everything"], ["Scroll", "Move the board"]]],
  ["While dragging", [["Shift", "Move in a straight line, or keep the proportions"]]],
];
export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Keyboard shortcuts" width="max-w-2xl" onClose={onClose}>
      <div className="grid grid-cols-1 max-h-[65vh] gap-x-8 gap-y-5 overflow-y-auto sm:grid-cols-2">
        {KEYS.map(([title, rows]) => (
          <section key={title}>
            <h3 className="mb-1 text-sm font-semibold">{title}</h3>
            <dl>{rows.map(([k, what]) => <div key={k} className="flex justify-between gap-4 border-b border-line py-1.5 text-[13px] last:border-0"><dt className="text-ink-2">{what}</dt><dd className="shrink-0 text-right font-medium">{k}</dd></div>)}</dl>
          </section>
        ))}
      </div>
      <p className="mt-4 text-[13px] text-ink-3">To add a note or shape without a mouse, choose its tool and press Enter. It lands in the middle of the view.</p>
    </Dialog>
  );
}
