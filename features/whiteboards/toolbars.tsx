"use client";
import { useState, type ReactNode } from "react";
import { BringToFront, Circle, CircleArrowOutUpRight, Copy, Diamond, Hand, Maximize, Minus, MousePointer2, MoveUpRight, PenLine, Pencil, Plus, Redo2, Search, SendToBack, Spline, Square, SquareCheckBig, StickyNote, Trash2, Type, Undo2, type LucideIcon } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { IconButton } from "@/components/ui/controls";
import { MenuItem, Popover, useClosePopover } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import type { BoardItem } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import type { Tool } from "./canvas";
import { canConnect } from "./geometry";
import { PALETTE, TONES, type Theme } from "./palette";
import { textSize } from "./shapes";

const BAR = "absolute z-10 flex rounded-xl border border-line bg-surface p-1 shadow-card";
export const TOOLS: { id: Tool; key: string; label: string; icon: LucideIcon }[] = [
  { id: "select", key: "V", label: "Select", icon: MousePointer2 }, { id: "hand", key: "H", label: "Move the board", icon: Hand },
  { id: "note", key: "N", label: "Sticky note", icon: StickyNote }, { id: "text", key: "T", label: "Text", icon: Type },
  { id: "rect", key: "R", label: "Rectangle", icon: Square }, { id: "ellipse", key: "O", label: "Ellipse", icon: Circle }, { id: "diamond", key: "D", label: "Diamond", icon: Diamond },
  { id: "arrow", key: "A", label: "Arrow", icon: MoveUpRight }, { id: "pen", key: "P", label: "Pen", icon: PenLine },
];

export function Toolbar({ tool, onTool, onTask, onNewTask }: { tool: Tool; onTool: (t: Tool, byKeyboard: boolean) => void; onTask: (id: string) => void; onNewTask: () => void }) {
  return (
    <div role="toolbar" aria-label="Drawing tools" aria-orientation="vertical" className={cn(BAR, "bottom-3 left-1/2 max-w-[calc(100%-1rem)] -translate-x-1/2 gap-0.5 overflow-x-auto roomy:top-1/2 roomy:bottom-auto roomy:left-3 roomy:max-w-none roomy:translate-x-0 roomy:-translate-y-1/2 roomy:flex-col roomy:overflow-visible")}>
      {TOOLS.map(({ id, key, label, icon }) => (
        <IconButton key={id} icon={icon} label={`${label} (${key})`} aria-pressed={tool === id} active={tool === id} className={cn("size-9", tool === id && "bg-sun! text-[#2b1b00]!")} onClick={(e) => onTool(id, e.detail === 0)} />
      ))}
      <Popover label="Add a task" className="w-80" wrapperClassName="shrink-0" trigger={(p) => <IconButton icon={SquareCheckBig} label="Task (K)" data-task-tool className="size-9" {...p} />}><TaskSearch onPick={onTask} onNew={onNewTask} /></Popover>
    </div>
  );
}
function TaskSearch({ onPick, onNew }: { onPick: (id: string) => void; onNew: () => void }) {
  const { tasks, uid, isDone, statusOf } = useWorkspace();
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const rank = (t: (typeof tasks)[number]) => (isDone(t) ? 2 : t.assigneeIds.includes(uid) ? 0 : 1);
  const found = tasks.filter((t) => words.every((w) => t.title.toLowerCase().includes(w))).sort((a, b) => rank(a) - rank(b) || b.updatedAt - a.updatedAt);
  return (
    <>
      <label className="flex items-center gap-2 border-b border-line px-2.5 pt-1 pb-2"><Search className="size-4 text-ink-3" aria-hidden /><input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a task to put on the board" aria-label="Find a task" className="w-full bg-transparent text-sm outline-none" /></label>
      <div className="pt-1">
        <MenuItem icon={Plus} onSelect={onNew}>New task</MenuItem>
        {found.slice(0, 30).map((t) => <MenuItem key={t.id} before={<StatusDot status={statusOf(t)} />} onSelect={() => onPick(t.id)}>{t.title}</MenuItem>)}
        {!found.length && <p className="p-3 text-center text-sm text-ink-3">{words.length ? `No task matches “${q}”.` : "There are no tasks yet."}</p>}
        {found.length > 30 && <p className="px-2.5 py-1.5 text-xs text-ink-3">{found.length - 30} more. Type to narrow it down.</p>}
      </div>
    </>
  );
}

export function ZoomBar({ zoom, onZoom, onFit, onUndo, onRedo, canUndo, canRedo }: { zoom: number; onZoom: (to: number) => void; onFit: () => void; onUndo: () => void; onRedo: () => void; canUndo: boolean; canRedo: boolean }) {
  return (
    <div role="toolbar" aria-label="Zoom and history" className={cn(BAR, "right-3 bottom-17 items-center roomy:bottom-3")}>
      <IconButton icon={Undo2} label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={onUndo} />
      <IconButton icon={Redo2} label="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={onRedo} />
      <span className="mx-1 h-5 w-px bg-line" aria-hidden />
      <IconButton icon={Minus} label="Zoom out (-)" className="max-sm:hidden" onClick={() => onZoom(zoom / 1.25)} />
      <button type="button" className="h-8 min-w-12 rounded-lg text-[13px] tabular-nums hover:bg-sunken" aria-label={`Zoom is ${Math.round(zoom * 100)}%. Set it to 100%`} title="Zoom to 100% (0)" onClick={() => onZoom(1)}>{Math.round(zoom * 100)}%</button>
      <IconButton icon={Plus} label="Zoom in (+)" className="max-sm:hidden" onClick={() => onZoom(zoom * 1.25)} />
      <IconButton icon={Maximize} label="Show everything (1)" onClick={onFit} />
    </div>
  );
}

const TEXT_SIZES = [{ size: 14, label: "Small" }, { size: 20, label: "Medium" }, { size: 32, label: "Large" }, { size: 56, label: "Huge" }];
export interface SelectionActions {
  color: (id: string) => void; textSize: (size: number) => void; edit: () => void; duplicate: () => void; front: () => void; back: () => void; connect: () => void; makeTask: () => void; openTask: () => void; remove: () => void;
}
export function SelectionBar({ items, theme, act }: { items: BoardItem[]; theme: Theme; act: SelectionActions }) {
  const one = items.length === 1 ? items[0] : null;
  const colored = items.filter((i) => i.type !== "task");
  const color = colored.length && colored.every((i) => i.color === colored[0].color) ? colored[0].color : null;
  const tone = PALETTE[theme].tones[color ?? ""];
  const texts = items.filter((i) => i.type === "text");
  const wordy = one && one.type !== "arrow" && one.type !== "pen" && one.type !== "task" && one.text.trim();
  return (
    <div role="toolbar" aria-label={items.length === 1 ? "Selected item" : `${items.length} selected items`} className={cn(BAR, "top-3 left-1/2 max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto")}>
      {items.length > 1 && <span className="shrink-0 px-2 text-[13px] text-ink-2">{items.length} selected</span>}
      {colored.length > 0 && (
        <Popover label="Color" className="min-w-0" wrapperClassName="shrink-0" trigger={(p) => <button type="button" {...p} aria-label={`Color: ${TONES.find((t) => t.id === color)?.label ?? "mixed"}`} title="Color" className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-sunken"><span className="size-5 rounded-full border-2" style={tone ? { background: tone.fill, borderColor: tone.line } : { borderColor: "var(--ink-3)" }} /></button>}>
          <ColorList theme={theme} value={color} onPick={act.color} />
        </Popover>
      )}
      {texts.length > 0 && texts.length === items.length && (
        <Popover label="Text size" role="menu" wrapperClassName="shrink-0" trigger={(p) => <IconButton icon={Type} label="Text size" {...p} />}>
          {TEXT_SIZES.map((s) => <MenuItem key={s.size} selected={texts.every((t) => textSize(t) === s.size)} onSelect={() => act.textSize(s.size)}>{s.label}</MenuItem>)}
        </Popover>
      )}
      {one && one.type !== "pen" && one.type !== "task" && <Act icon={Pencil} label={one.type === "arrow" ? "Edit label (Enter)" : "Edit text (Enter)"} onClick={act.edit} />}
      {one?.type === "task" && <Act icon={CircleArrowOutUpRight} label="Open task (Enter)" onClick={act.openTask} />}
      {wordy && <Act icon={SquareCheckBig} label="Turn into a task" onClick={act.makeTask}>Make task</Act>}
      {items.length === 2 && items.every(canConnect) && <Act icon={Spline} label="Connect with an arrow" onClick={act.connect}>Connect</Act>}
      <Act icon={Copy} label="Duplicate (Ctrl+D)" onClick={act.duplicate} />
      <Act icon={BringToFront} label="Bring to front (])" onClick={act.front} />
      <Act icon={SendToBack} label="Send to back ([)" onClick={act.back} />
      <Act icon={Trash2} label="Delete (Del)" onClick={act.remove} />
    </div>
  );
}
function Act({ icon: Icon, label, onClick, children }: { icon: LucideIcon; label: string; onClick: () => void; children?: ReactNode }) {
  if (!children) return <IconButton icon={Icon} label={label} onClick={onClick} />;
  return <button type="button" title={label} onClick={onClick} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-ink-2 hover:bg-sunken hover:text-ink"><Icon className="size-4" aria-hidden />{children}</button>;
}
function ColorList({ theme, value, onPick }: { theme: Theme; value: string | null; onPick: (id: string) => void }) {
  const close = useClosePopover();
  return (
    <div className="flex gap-1 p-1">
      {TONES.map((t) => {
        const tone = PALETTE[theme].tones[t.id];
        return <button key={t.id} type="button" data-item aria-label={t.label} title={t.label} aria-pressed={t.id === value} onClick={() => { close(); onPick(t.id); }} className={cn("size-7 rounded-full border-2", t.id === value && "ring-2 ring-ink ring-offset-2 ring-offset-surface")} style={{ background: tone.fill, borderColor: tone.line }} />;
      })}
    </div>
  );
}
