"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { IconButton } from "@/components/ui/controls";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { shortId } from "@/lib/data/core";
import { updateTask } from "@/lib/data/tasks";
import type { ChecklistItem, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { quote } from "./helpers";
import { AddButton, AddRow, GrowingText, Section } from "./parts";
import { Progress } from "./subtasks";
import { ConflictNote, useDraft } from "./use-draft";

export function Checklist({ task }: { task: Task }) {
  const { wid } = useWorkspace();
  const [adding, setAdding] = useState(false);
  const box = useRef<HTMLUListElement>(null);
  const moved = useRef<{ id: string; by: number } | null>(null);
  const items = task.checklist;
  const done = items.filter((i) => i.done).length;
  const save = (checklist: ChecklistItem[], activity?: string) => attempt(updateTask(wid, task.id, { checklist }, activity));
  const patch = (id: string, p: Partial<ChecklistItem>, activity?: string) => save(items.map((i) => (i.id === id ? { ...i, ...p } : i)), activity);
  const move = (at: number, by: number) => {
    const next = [...items];
    next.splice(at + by, 0, ...next.splice(at, 1));
    moved.current = { id: items[at].id, by };
    void save(next);
  };
  // Reordering the DOM drops focus, so put it back on the row that moved.
  useLayoutEffect(() => {
    const m = moved.current;
    if (!m) return;
    moved.current = null;
    const row = box.current?.querySelector(`[data-id="${m.id}"]`);
    (row?.querySelector<HTMLElement>(`[data-move="${m.by}"]:not(:disabled)`) ?? row?.querySelector<HTMLElement>("[data-move]:not(:disabled)"))?.focus();
  }, [items]);
  return (
    <Section title="Checklist" note={items.length ? `${done} of ${items.length} done` : undefined} action={<AddButton label="Add item" open={adding} onClick={() => setAdding((a) => !a)} />}>
      {items.length > 0 && <Progress done={done} total={items.length} />}
      <ul ref={box}>
        {items.map((item, i) => (
          <li key={item.id} data-id={item.id} className="group -mx-1.5 flex items-start gap-1 rounded-lg px-1.5 hover:bg-sunken focus-within:bg-sunken">
            <span className="inline-flex size-7 shrink-0 items-center justify-center pt-1"><input type="checkbox" checked={item.done} aria-label={`${item.text} is done`} className="size-4 accent-brand" onChange={(e) => void patch(item.id, { done: e.target.checked }, e.target.checked ? `ticked ${quote(item.text)}` : `unticked ${quote(item.text)}`)} /></span>
            <ItemText item={item} onSave={(text) => patch(item.id, { text })} />
            <span className="flex shrink-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
              <IconButton icon={ArrowUp} label={`Move ${item.text} up`} data-move="-1" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} />
              <IconButton icon={ArrowDown} label={`Move ${item.text} down`} data-move="1" className="size-7" disabled={i === items.length - 1} onClick={() => move(i, 1)} />
              <IconButton icon={X} label={`Remove ${item.text}`} className="size-7" onClick={() => void save(items.filter((x) => x.id !== item.id), `removed ${quote(item.text)} from the checklist`)} />
            </span>
          </li>
        ))}
      </ul>
      {adding && <AddRow label="Checklist item" placeholder="Write a step, then press Enter" onAdd={(text) => void save([...items, { id: shortId(), text, done: false }])} onClose={() => setAdding(false)} />}
    </Section>
  );
}
function ItemText({ item, onSave }: { item: ChecklistItem; onSave: (text: string) => Promise<unknown> }) {
  const draft = useDraft(item.text, (next) => { const t = next.replace(/\s+/g, " ").trim(); return t && t !== item.text ? onSave(t) : undefined; }, "a checklist item");
  return (
    <div className="min-w-0 flex-1">
      <GrowingText aria-label="Checklist item text" value={draft.text} maxLength={300} onChange={(e) => draft.change(e.target.value.replace(/\n/g, " "))} onBlur={draft.flush}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); }
          if (e.key === "Escape" && draft.text !== item.text) { e.stopPropagation(); draft.reset(); }
        }}
        className={cn("rounded-md bg-transparent px-1 py-1 text-sm leading-5 outline-none focus:bg-surface focus:ring-2 focus:ring-brand/40", item.done && "text-ink-3 line-through")} />
      <ConflictNote draft={draft} what="this item" />
    </div>
  );
}
