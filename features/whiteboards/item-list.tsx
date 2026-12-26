"use client";
import { useState } from "react";
import { MoreHorizontal, Pencil, SquareArrowOutUpRight, Trash2, X } from "lucide-react";
import { Button, IconButton, Textarea } from "@/components/ui/controls";
import { Dialog, Menu, MenuItem } from "@/components/ui/overlay";
import type { BoardItem } from "@/lib/types";

/** The board as a list, for people who can't or don't want to use the canvas. Read top to bottom, left to right. */
export function ItemList({ items, name, selected, onToggle, onGo, onText, onOpenTask, onDelete, onAdd, onClose }: {
  items: BoardItem[]; name: (i: BoardItem) => string; selected: string[]; onToggle: (id: string) => void; onGo: (id: string) => void; onText: (i: BoardItem, text: string) => void;
  onOpenTask: (taskId: string) => void; onDelete: (id: string) => void; onAdd: (text: string) => void; onClose: () => void;
}) {
  const [text, setText] = useState<{ item: BoardItem | null; value: string } | null>(null);
  const sorted = [...items].sort((a, b) => Number(a.type === "arrow") - Number(b.type === "arrow") || Math.round(a.y / 80) - Math.round(b.y / 80) || a.x - b.x);
  return (
    <aside aria-label="Item list" className="absolute inset-y-0 right-0 z-20 flex w-full flex-col border-l border-line bg-surface sm:w-80">
      <div className="flex items-start justify-between gap-2 px-4 pt-3 pb-2">
        <div><h2 className="font-semibold">Items on this board</h2><p className="text-[13px] text-ink-3">Tick two items to connect them with an arrow.</p></div>
        <IconButton icon={X} label="Close item list" onClick={onClose} />
      </div>
      <div className="px-4 pb-2"><Button size="sm" onClick={() => setText({ item: null, value: "" })}>Add a note</Button></div>
      {!items.length && <p className="px-4 text-[13px] text-ink-3">Nothing here yet.</p>}
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {sorted.map((i) => {
          const label = name(i);
          return (
            <li key={i.id} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-sunken">
              <input type="checkbox" className="accent-brand" aria-label={`Select ${label}`} checked={selected.includes(i.id)} onChange={() => onToggle(i.id)} />
              <button type="button" className="min-w-0 flex-1 truncate py-1 text-left text-[13px]" title={label} onClick={() => onGo(i.id)}>{label}</button>
              <Menu label={`Options for ${label}`} align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label={`Options for ${label}`} {...p} />}>
                {i.type === "task" && i.taskId && <MenuItem icon={SquareArrowOutUpRight} onSelect={() => onOpenTask(i.taskId!)}>Open task</MenuItem>}
                {i.type !== "task" && i.type !== "pen" && <MenuItem icon={Pencil} onSelect={() => setText({ item: i, value: i.text })}>{i.type === "arrow" ? "Edit label" : "Edit text"}</MenuItem>}
                <MenuItem icon={Trash2} danger onSelect={() => onDelete(i.id)}>Delete</MenuItem>
              </Menu>
            </li>
          );
        })}
      </ul>
      {text && (
        <Dialog title={text.item ? "Edit text" : "Add a note"} onClose={() => setText(null)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (text.item) onText(text.item, text.value); else onAdd(text.value); setText(null); }}>
            <Textarea data-autofocus aria-label="Text" rows={5} maxLength={10_000} value={text.value} onChange={(e) => setText({ ...text, value: e.target.value })} />
            <div className="flex justify-end gap-2"><Button onClick={() => setText(null)}>Cancel</Button><Button type="submit" variant="primary">{text.item ? "Save" : "Add note"}</Button></div>
          </form>
        </Dialog>
      )}
    </aside>
  );
}
