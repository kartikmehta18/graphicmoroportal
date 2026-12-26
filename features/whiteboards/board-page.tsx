"use client";
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Download, Keyboard, ListTree, MoreHorizontal, Pencil, PenTool, Trash2 } from "lucide-react";
import { NameDialog } from "@/components/shell/name-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { Button, EmptyState, ErrorNote, IconButton, Spinner } from "@/components/ui/controls";
import { ConfirmDialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { deleteBoard, duplicateBoard, newItemId, renameBoard } from "@/lib/data/whiteboards";
import { dayLabel } from "@/lib/dates";
import { openTask, useHref } from "@/lib/nav";
import type { BoardItem } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { useToday } from "../updates/helpers";
import { CLIP, copies, fromClipboard, nameOf, toClipboard, withArrows } from "./actions";
import { Canvas, shifted, SIZE, type Tool } from "./canvas";
import { HelpDialog, MakeTask } from "./dialogs";
import { exportBoard } from "./export";
import { arrowFields, center, endsBox, endsOf, fitView, round, toBoard, union, zoomAt, type Ends, type Point, type View } from "./geometry";
import { ItemList } from "./item-list";
import { useTheme } from "./palette";
import { textHeight, type Card } from "./shapes";
import { TextEditor } from "./text-editor";
import { SelectionBar, Toolbar, TOOLS, ZoomBar } from "./toolbars";
import { useBoard, type Changes } from "./use-board";

type Dlg = { kind: "rename" | "delete" | "help" } | { kind: "task"; from: BoardItem | null };
const NUDGE: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function BoardPage({ id }: { id: string }) {
  const { wid, uid, isAdmin, tasks, statusOf, isDone, person } = useWorkspace();
  const board = useBoard(id);
  const { items, byId, saved } = board;
  const router = useRouter();
  const href = useHref();
  const theme = useTheme();
  const day = useToday();
  const wrap = useRef<HTMLDivElement>(null);
  const pasted = useRef(0);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [panning, setPanning] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState<BoardItem | null>(null);
  const [colors, setColors] = useState({ note: "yellow", other: "ink" });
  const [list, setList] = useState(false);
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [said, setSaid] = useState("");

  const boxOf = (i: BoardItem) => (i.type === "arrow" ? endsBox(endsOf(i, byId)) : i);
  const everything = () => union(items.map(boxOf));
  if (!view && size && !board.loading) setView(fitView(everything(), size));

  // Task cards read the live task, so a new title or status shows up on every board.
  const linked = [...new Set(items.flatMap((i) => i.taskId ?? []))].sort().join();
  const cards = useMemo(() => {
    const all = new Map(tasks.map((t) => [t.id, t]));
    return new Map(linked.split(",").filter(Boolean).map((tid): [string, Card] => {
      const t = all.get(tid);
      if (!t) return [tid, { title: "", status: "", color: "", kind: "open", meta: "", late: false, gone: true }];
      const s = statusOf(t);
      const done = isDone(t);
      const who = t.assigneeIds.map((a) => person(a).name.split(" ")[0]).join(", ");
      return [tid, { title: t.title, status: s.name, color: s.color, kind: s.kind, late: !done && !!t.dueDate && t.dueDate < day, gone: false, meta: `${t.dueDate && !done ? `, due ${dayLabel(t.dueDate)}` : ""}${who ? `, ${who}` : ""}` }];
    }));
  }, [linked, tasks, statusOf, isDone, person, day]);

  // Focus falls to the page when a focused button goes away with the selection. Shortcuts need it on the canvas.
  const quiet = !!view && !editing && !dlg && !picked.some((x) => byId.has(x));
  useEffect(() => { if (quiet && document.activeElement === document.body) wrap.current?.querySelector<HTMLElement>("[data-canvas]")?.focus({ preventScroll: true }); }, [quiet]);

  const crumb = <Link href={href("whiteboards")} className="hover:underline">Whiteboards</Link>;
  if (board.error) return <><PageHeader title="Whiteboard" eyebrow={crumb} /><div className="p-6"><ErrorNote>This whiteboard did not load. Check your connection, then reload.</ErrorNote></div></>;
  if (!board.board) return <><PageHeader title="Whiteboard" eyebrow={crumb} />{board.loading ? <Spinner label="Opening whiteboard" /> : <EmptyState icon={PenTool} title="This whiteboard is gone" action={<Link href={href("whiteboards")} className="font-medium text-brand-ink underline underline-offset-2">See all whiteboards</Link>}>Someone deleted it, or the link is wrong.</EmptyState>}</>;
  const { board: meta } = board;

  const selected = picked.filter((x) => byId.has(x));
  const chosen = selected.map((x) => byId.get(x)!);
  const top = () => items.at(-1)?.z ?? 0;
  const label = (i: BoardItem) => nameOf(i, byId, (tid) => tasks.find((t) => t.id === tid)?.title);
  const focusCanvas = () => wrap.current?.querySelector<HTMLElement>("[data-canvas]")?.focus({ preventScroll: true });
  const select = (next: string[]) => {
    if (next.length === selected.length && next.every((x, i) => x === selected[i])) return;
    setPicked(next);
    const only = next.length === 1 ? byId.get(next[0]) : undefined;
    setSaid(only ? `Selected ${label(only)}` : next.length ? `${next.length} items selected` : "Nothing selected");
  };
  const middle = (): Point => (size && view ? toBoard(view, { x: size.w / 2, y: size.h / 2 }) : { x: 0, y: 0 });
  /** Moves the view only when the item is out of sight. */
  const reveal = (i: BoardItem) => {
    if (!size || !view) return;
    const c = center(boxOf(i));
    const [x, y] = [c.x * view.k + view.x, c.y * view.k + view.y];
    if (x < 60 || y < 60 || x > size.w - 60 || y > size.h - 60) setView({ ...view, x: size.w / 2 - c.x * view.k, y: size.h / 2 - c.y * view.k });
  };

  const place = (item: Omit<BoardItem, "id" | "z" | "createdBy" | "color">, newId: string) => {
    const full: BoardItem = { ...item, id: newId, z: top() + 1, createdBy: uid, color: item.type === "note" ? colors.note : colors.other };
    const fields: Changes[string] = { ...item, z: full.z, color: full.color };
    board.commit({ [newId]: fields });
    if (item.type === "pen") return;
    setTool("select");
    setPicked([newId]);
    setSaid(`Added ${label(full)}`);
    if (item.type !== "arrow" && item.type !== "task" && !item.text) setEditing(full);
  };
  const placeAtMiddle = (type: keyof typeof SIZE, more: { text?: string; taskId?: string } = {}) => {
    const s = SIZE[type];
    const at = middle();
    // Step aside until it does not cover another item exactly.
    while (items.some((i) => Math.abs(i.x - (at.x - s.w / 2)) < 12 && Math.abs(i.y - (at.y - s.h / 2)) < 12)) { at.x += 28; at.y += 28; }
    place({ type, x: round(at.x - s.w / 2), y: round(at.y - s.h / 2), ...s, text: more.text ?? "", points: type === "text" ? [20] : [], fromId: null, toId: null, taskId: more.taskId ?? null }, newItemId(wid, id));
  };
  const pickTool = (t: Tool, byKeyboard: boolean) => {
    setTool(t);
    // Pressing a tool button with the keyboard adds the item; the mouse says where it goes.
    if (byKeyboard && t in SIZE) placeAtMiddle(t as keyof typeof SIZE);
    else if (!byKeyboard) focusCanvas();
  };

  const remove = (ids: string[]) => {
    if (!ids.length) return;
    const all = withArrows(ids, items);
    board.settle();
    board.commit(Object.fromEntries(all.map((x) => [x, null])));
    setSaid(all.length === 1 ? "Deleted 1 item" : `Deleted ${all.length} items`);
  };
  const addCopies = (from: BoardItem[], source: Map<string, BoardItem>, by: Point) => {
    if (!from.length) return;
    board.settle();
    const { changes, ids } = copies(from, source, by, top(), wid, id);
    board.commit(changes);
    setPicked(ids);
    setSaid(ids.length === 1 ? "Copied 1 item" : `Copied ${ids.length} items`);
  };
  const reorder = (front: boolean) => {
    const order = [...chosen].sort((a, b) => a.z - b.z);
    const edge = front ? top() + 1 : (items[0]?.z ?? 0) - order.length;
    board.commit(Object.fromEntries(order.map((i, n) => [i.id, { z: edge + n }])));
  };
  const connect = () => {
    const [a, b] = chosen;
    const ends: Ends = [center(a).x, center(a).y, center(b).x, center(b).y];
    place({ type: "arrow", ...arrowFields(ends), text: "", fromId: a.id, toId: b.id, taskId: null }, newItemId(wid, id));
    focusCanvas();
  };
  const edit = (i: BoardItem) => {
    if (i.type === "pen") return;
    if (i.type === "task") return i.taskId ? openTask(i.taskId) : undefined;
    board.settle();
    setPicked([i.id]);
    setEditing(saved.get(i.id) ?? i);
  };
  const textFields = (i: BoardItem, text: string) => (i.type === "text" ? { text, h: textHeight(i, text) } : { text });
  const saveText = (item: BoardItem, text: string) => {
    const now = saved.get(item.id);
    if (item.type === "text" && !text.trim()) return board.commit({ [item.id]: null });
    if (text === item.text) return;
    if (now) return board.commit({ [item.id]: textFields(now, text) }, { [item.id]: textFields(now, item.text) });
    const copy: Partial<BoardItem> = { ...item, ...textFields(item, text) };
    delete copy.id;
    board.commit({ [item.id]: copy });
    toast("Someone deleted this item while you were typing, so it was put back with your text.");
  };
  const selectAll = () => select(items.map((i) => i.id));
  const fit = () => size && setView(fitView(everything(), size));
  const zoom = (to: number) => size && setView((v) => v && zoomAt(v, { x: size.w / 2, y: size.h / 2 }, to));
  const exportAs = (kind: "png" | "svg", what: BoardItem[]) => void attempt(exportBoard(kind, meta.name, what, byId, cards, theme), "The file could not be made. Try again, or export fewer items.");

  const inside = (e: { currentTarget: Element; target: EventTarget }) => e.currentTarget.contains(e.target as Node) && !(e.target as Element).closest("input,textarea,select");
  const onKeyDown = (e: KeyboardEvent) => {
    if (!inside(e) || e.altKey) return;
    const onButton = !!(e.target as Element).closest("button");
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const done = (run: () => void) => { e.preventDefault(); run(); };
    if (e.ctrlKey || e.metaKey) {
      if (key === "z") done(e.shiftKey ? board.redo : board.undo);
      else if (key === "y") done(board.redo);
      else if (key === "a") done(selectAll);
      else if (key === "d") done(() => addCopies(chosen, byId, { x: 24, y: 24 }));
      return;
    }
    if (key === " ") { if (!onButton) done(() => setPanning(true)); return; }
    if (key === "Enter") { if (!onButton) done(() => (tool in SIZE ? placeAtMiddle(tool as keyof typeof SIZE) : chosen.length === 1 ? edit(chosen[0]) : undefined)); return; }
    if (key === "Escape") return void (tool !== "select" ? done(() => setTool("select")) : selected.length ? done(() => { board.cancel(); select([]); }) : undefined);
    if (key === "Delete" || key === "Backspace") return done(() => remove(selected));
    const by = NUDGE[key];
    if (by) {
      if (!chosen.length) return;
      const n = e.shiftKey ? 25 : 5;
      return done(() => board.previewThenSettle(shifted(chosen, by[0] * n, by[1] * n)));
    }
    const t = TOOLS.find((x) => x.key.toLowerCase() === key);
    if (t) return done(() => setTool(t.id));
    if (key === "k") return done(() => wrap.current?.querySelector<HTMLElement>("[data-task-tool]")?.click());
    if (key === "]" && chosen.length) return done(() => reorder(true));
    if (key === "[" && chosen.length) return done(() => reorder(false));
    if (key === "+" || key === "=") return done(() => zoom((view?.k ?? 1) * 1.25));
    if (key === "-") return done(() => zoom((view?.k ?? 1) / 1.25));
    if (key === "0") return done(() => zoom(1));
    if (key === "1") return done(fit);
    if (key === "?") return done(() => setDlg({ kind: "help" }));
  };
  const onCopy = (e: ClipboardEvent) => {
    if (!inside(e) || !chosen.length) return;
    e.preventDefault();
    e.clipboardData.setData(CLIP, toClipboard(chosen, byId));
    e.clipboardData.setData("text/plain", chosen.map((i) => (i.type === "task" ? (cards.get(i.taskId ?? "")?.title ?? "") : i.text)).filter(Boolean).join("\n"));
    pasted.current = 0;
    if (e.type === "cut") remove(selected);
    else setSaid(chosen.length === 1 ? "Copied 1 item" : `Copied ${chosen.length} items`);
  };
  const onPaste = (e: ClipboardEvent) => {
    if (!inside(e)) return;
    e.preventDefault();
    const own = fromClipboard(e.clipboardData.getData(CLIP));
    if (!own.length) { const text = e.clipboardData.getData("text/plain").trim().slice(0, 10_000); if (text) placeAtMiddle("note", { text }); return; }
    const source = new Map(own.map((i) => [i.id, i]));
    const box = union(own)!;
    const here = view && size && own.every((i) => byId.has(i.id) || i.type === "arrow");
    const m = middle();
    const n = ++pasted.current * 24;
    // Next to the original on the same board; in the middle of the view anywhere else.
    addCopies(own, source, here ? { x: n, y: n } : { x: round(m.x - box.x - box.w / 2 + n - 24), y: round(m.y - box.y - box.h / 2 + n - 24) });
  };

  const current = editing && (byId.get(editing.id) ?? editing);
  const mayDelete = isAdmin || meta.createdBy === uid;
  return (
    <>
      <PageHeader title={meta.name} eyebrow={crumb} actions={<>
        <Button size="sm" icon={ListTree} aria-expanded={list} aria-label="Item list" onClick={() => setList(!list)}><span className="max-sm:hidden">Item list</span></Button>
        <Menu label="Export" align="end" trigger={(p) => <Button size="sm" icon={Download} aria-label="Export" disabled={!items.length} {...p}><span className="max-sm:hidden">Export</span></Button>}>
          <MenuItem onSelect={() => exportAs("png", items)}>Whole board as PNG</MenuItem>
          <MenuItem onSelect={() => exportAs("svg", items)}>Whole board as SVG</MenuItem>
          {chosen.length > 0 && <><MenuSeparator /><MenuItem onSelect={() => exportAs("png", items.filter((i) => selected.includes(i.id)))}>Selection as PNG</MenuItem><MenuItem onSelect={() => exportAs("svg", items.filter((i) => selected.includes(i.id)))}>Selection as SVG</MenuItem></>}
        </Menu>
        <IconButton icon={Keyboard} label="Keyboard shortcuts (?)" className="max-sm:hidden" onClick={() => setDlg({ kind: "help" })} />
        <Menu label="Whiteboard options" align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label="Whiteboard options" {...p} />}>
          <MenuItem icon={Pencil} onSelect={() => setDlg({ kind: "rename" })}>Rename</MenuItem>
          <MenuItem icon={Copy} onSelect={async () => { const copy = await attempt(duplicateBoard(wid, id, `${meta.name} copy`)); if (copy) router.push(href(`whiteboards/${copy}`)); }}>Duplicate</MenuItem>
          <MenuItem icon={Keyboard} onSelect={() => setDlg({ kind: "help" })}>Keyboard shortcuts</MenuItem>
          {mayDelete && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setDlg({ kind: "delete" })}>Delete whiteboard</MenuItem></>}
        </Menu>
      </>} />
      <p className="sr-only" aria-live="polite">{said}</p>
      <div className="relative min-h-0 flex-1">
        <div ref={wrap} className={cn("absolute inset-0", list && "sm:right-80")} onKeyDown={onKeyDown} onKeyUp={(e) => { if (e.key === " ") setPanning(false); }} onBlur={() => setPanning(false)} onCopy={onCopy} onCut={onCopy} onPaste={onPaste}>
          <Canvas board={board} theme={theme} cards={cards} penColor={colors.other} view={view ?? { x: 0, y: 0, k: 1 }} setView={(change) => setView((v) => v && change(v))} onSize={setSize} tool={tool} panning={panning}
            selected={selected} select={select} editing={editing?.id ?? null} edit={(x) => edit(byId.get(x)!)} place={place} openTask={openTask}>
            {current && view && (
              <TextEditor key={current.id} item={{ ...current, text: editing.text }} ends={current.type === "arrow" ? endsOf(current, byId) : undefined} view={view} theme={theme}
                onPause={(text) => { const now = saved.get(current.id); if (now) board.write({ [current.id]: textFields(now, text) }); }}
                onDone={(text, back) => { setEditing(null); saveText(editing, text); if (back) focusCanvas(); }} />
            )}
          </Canvas>
          {board.loading ? <Spinner label="Loading items" /> : !items.length && tool === "select" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-16"><p className="max-w-xs text-center text-sm text-ink-3">An empty board. Pick a tool, then click where the note or shape should go. Press <b className="font-semibold text-ink-2">N</b> for a sticky note.</p></div>
          )}
          <Toolbar tool={tool} onTool={pickTool} onTask={(taskId) => placeAtMiddle("task", { taskId })} onNewTask={() => setDlg({ kind: "task", from: null })} />
          {chosen.length > 0 && !editing && (
            <SelectionBar items={chosen} theme={theme} act={{
              color: (color) => { setColors((c) => ({ note: chosen.some((i) => i.type === "note") ? color : c.note, other: chosen.some((i) => i.type !== "note") ? color : c.other })); board.commit(Object.fromEntries(chosen.map((i) => [i.id, { color }]))); },
              textSize: (px) => board.commit(Object.fromEntries(chosen.map((i) => { const next = { ...i, points: [px] }; return [i.id, { points: [px], h: textHeight(next, i.text) }]; }))),
              edit: () => edit(chosen[0]), duplicate: () => addCopies(chosen, byId, { x: 24, y: 24 }), front: () => reorder(true), back: () => reorder(false), connect,
              makeTask: () => setDlg({ kind: "task", from: chosen[0] }), openTask: () => edit(chosen[0]), remove: () => { remove(selected); focusCanvas(); },
            }} />
          )}
          <ZoomBar zoom={view?.k ?? 1} onZoom={zoom} onFit={fit} onUndo={board.undo} onRedo={board.redo} canUndo={board.canUndo} canRedo={board.canRedo} />
        </div>
        {list && <ItemList items={items} name={label} selected={selected} onClose={() => setList(false)}
          onToggle={(x) => select(selected.includes(x) ? selected.filter((y) => y !== x) : [...selected, x])} onGo={(x) => { select([x]); reveal(byId.get(x)!); }}
          onText={(i, text) => saveText(saved.get(i.id) ? { ...i, text: saved.get(i.id)!.text } : i, text)} onOpenTask={openTask} onDelete={(x) => remove([x])} onAdd={(text) => text.trim() && placeAtMiddle("note", { text })} />}
      </div>

      {dlg?.kind === "help" && <HelpDialog onClose={() => setDlg(null)} />}
      {dlg?.kind === "task" && <MakeTask text={dlg.from?.text ?? ""} onClose={() => setDlg(null)} onDone={(taskId) => {
        const from = dlg.from && saved.get(dlg.from.id);
        setDlg(null);
        toast("Task created", { action: { label: "Open", run: () => openTask(taskId) } });
        if (from) board.commit({ [from.id]: { type: "task", taskId, w: Math.max(from.w, SIZE.task.w), h: SIZE.task.h } });
        else placeAtMiddle("task", { taskId });
        requestAnimationFrame(focusCanvas);
      }} />}
      {dlg?.kind === "rename" && <NameDialog title="Rename whiteboard" initial={meta.name} submitLabel="Save" onClose={() => setDlg(null)} onSubmit={(name) => renameBoard(wid, id, name)} />}
      {dlg?.kind === "delete" && <ConfirmDialog title={`Delete ${meta.name}?`} confirmLabel="Delete whiteboard" onClose={() => setDlg(null)} onConfirm={async () => { await deleteBoard(wid, id); router.push(href("whiteboards")); }}>This deletes the board and everything drawn on it for everyone. Tasks linked from it stay. It can’t be undone.</ConfirmDialog>}
    </>
  );
}
