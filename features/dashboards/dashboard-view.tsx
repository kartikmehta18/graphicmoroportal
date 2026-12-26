"use client";
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { closestCenter, DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragMoveEvent } from "@dnd-kit/core";
import { Check, Copy, GripVertical, LayoutDashboard, MoreHorizontal, MoveDiagonal2, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { NameDialog } from "@/components/shell/name-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { Button, EmptyState, ErrorNote, IconButton, Spinner } from "@/components/ui/controls";
import { ConfirmDialog, Dialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { createDashboard, deleteDashboard, MAX_WIDGETS, renameDashboard } from "@/lib/data/dashboards";
import { shortId } from "@/lib/data/core";
import { useHref } from "@/lib/nav";
import type { Task, Widget, WidgetType } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { count } from "../reports/report-data";
import { useToday } from "../updates/helpers";
import { fitSize, insertWidget, makeWidget, moveWidget, patchConfig, patchWidget, removeWidget, WIDGETS } from "./model";
import { useDashboard } from "./use-dashboard";
import { TaskRows } from "./widget-card";
import { AddWidgetDialog, WidgetSettings } from "./widget-settings";
import { BODIES } from "./widgets";

type Dlg = { kind: "add" | "rename" | "delete" } | { kind: "new"; widget: Widget } | { kind: "settings"; id: string } | { kind: "tasks"; title: string; tasks: Task[] };
interface Target { id: string; after: boolean; across: boolean }
/** One grid row and the gap under it, in pixels. */
const ROW = 64;
const GAP = 16;
const underPointer: CollisionDetection = (a) => { const hit = pointerWithin(a); return hit.length ? hit : closestCenter(a); };
const focusSoon = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

export function DashboardView({ id }: { id: string }) {
  const { wid, uid, isAdmin } = useWorkspace();
  const { dashboard, loading, error, widgets, apply } = useDashboard(id);
  const router = useRouter();
  const href = useHref();
  const day = useToday();
  const grid = useRef<HTMLUListElement>(null);
  const [editing, setEditing] = useState(false);
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [sizing, setSizing] = useState<{ id: string; w: number; h: number } | null>(null);
  const [said, setSaid] = useState("");
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }));

  const crumb = <Link href={href("dashboards")} className="hover:underline">Dashboards</Link>;
  if (loading) return <><PageHeader title="Dashboard" eyebrow={crumb} /><Spinner label="Opening dashboard" /></>;
  if (error) return <><PageHeader title="Dashboard" eyebrow={crumb} /><div className="p-6"><ErrorNote>This dashboard did not load. Check your connection, then reload.</ErrorNote></div></>;
  if (!dashboard) return <><PageHeader title="Dashboard" eyebrow={crumb} /><EmptyState icon={LayoutDashboard} title="This dashboard is gone" action={<Link href={href("dashboards")} className="font-medium text-brand-ink underline underline-offset-2">See all dashboards</Link>}>Someone deleted it, or the link is wrong.</EmptyState></>;

  const label = (w: Widget) => `${w.title || WIDGETS[w.type].label}`;
  const place = (w: Widget, afterId: string | null) => {
    const next = moveWidget(w.id, afterId)(widgets);
    if (next.every((x, i) => x.id === widgets[i]?.id)) return;
    setSaid(`${label(w)} is now number ${next.findIndex((x) => x.id === w.id) + 1} of ${next.length}.`);
    void apply(moveWidget(w.id, afterId));
  };
  const step = (w: Widget, by: 1 | -1) => {
    const i = widgets.indexOf(w);
    if (by === 1 ? i < widgets.length - 1 : i > 0) place(w, by === 1 ? widgets[i + 1].id : (widgets[i - 2]?.id ?? null));
  };
  const resize = (w: Widget, width: number, height: number) => {
    const size = fitSize(w.type, width, height);
    if (size.w === w.w && size.h === w.h) return;
    setSaid(`${label(w)} is ${size.w} of 12 columns wide and ${size.h} rows tall.`);
    void apply(patchWidget(w.id, size));
  };
  const remove = (w: Widget) => {
    const before = widgets[widgets.indexOf(w) - 1]?.id ?? null;
    void apply(removeWidget(w.id));
    toast(`${label(w)} removed`, { action: { label: "Undo", run: () => void apply(insertWidget(w, before)) } });
  };
  const add = (widget: Widget, after?: string) => {
    if (widgets.length >= MAX_WIDGETS) return toast(`A dashboard holds up to ${MAX_WIDGETS} widgets. Remove one first, or start another dashboard.`, { tone: "error" });
    void apply(insertWidget(widget, after));
    setEditing(true);
    requestAnimationFrame(() => document.getElementById(`widget-${widget.id}`)?.scrollIntoView({ block: "nearest" }));
  };

  const onDragMove = ({ active, over, activatorEvent, delta }: DragMoveEvent) => {
    if (!over || over.id === active.id) return setTarget(null);
    const start = "touches" in activatorEvent ? (activatorEvent as TouchEvent).touches[0] : (activatorEvent as MouseEvent);
    // Widgets that fill the row stack, so the line goes above or below them.
    const across = over.rect.width > (grid.current?.offsetWidth ?? 0) * 0.7;
    const after = across ? start.clientY + delta.y > over.rect.top + over.rect.height / 2 : start.clientX + delta.x > over.rect.left + over.rect.width / 2;
    setTarget((t) => (t?.id === over.id && t.after === after && t.across === across ? t : { id: String(over.id), after, across }));
  };
  const onDragEnd = ({ active }: DragEndEvent) => {
    const w = widgets.find((x) => x.id === active.id);
    if (w && target) {
      const rest = widgets.filter((x) => x.id !== w.id);
      const i = rest.findIndex((x) => x.id === target.id);
      place(w, target.after ? target.id : (rest[i - 1]?.id ?? null));
    }
    setDragId(null);
    setTarget(null);
  };
  const sizeKey = (w: Widget) => (e: KeyboardEvent) => {
    const by = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!by) return;
    e.preventDefault();
    resize(w, w.w + by[0], w.h + by[1]);
  };
  const sizeDrag = (w: Widget) => (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button || !grid.current) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const column = (grid.current.offsetWidth + GAP) / 12;
    const from = { x: e.clientX, y: e.clientY };
    let size = fitSize(w.type, w.w, w.h);
    const move = (ev: globalThis.PointerEvent) => {
      size = fitSize(w.type, w.w + (ev.clientX - from.x) / column, w.h + (ev.clientY - from.y) / (ROW + GAP));
      setSizing((s) => (s?.id === w.id && s.w === size.w && s.h === size.h ? s : { id: w.id, ...size }));
    };
    const end = (ev: globalThis.PointerEvent) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      if (ev.type === "pointerup") resize(w, size.w, size.h);
      setSizing(null);
    };
    handle.setPointerCapture(e.pointerId);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  };

  const tools = (w: Widget, i: number) => (
    <div className="-mt-1 -mr-2 flex shrink-0">
      <IconButton icon={Settings2} label={`Settings for ${label(w)}`} onClick={() => setDlg({ kind: "settings", id: w.id })} />
      <Menu label={`Options for ${label(w)}`} align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label={`More for ${label(w)}`} {...p} />}>
        <MenuItem keepOpen disabled={i === 0} onSelect={() => step(w, -1)}>Move earlier</MenuItem>
        <MenuItem keepOpen disabled={i === widgets.length - 1} onSelect={() => step(w, 1)}>Move later</MenuItem>
        <MenuSeparator />
        <MenuItem keepOpen disabled={w.w >= 12} onSelect={() => resize(w, w.w + 1, w.h)}>Wider</MenuItem>
        <MenuItem keepOpen disabled={w.w <= WIDGETS[w.type].minW} onSelect={() => resize(w, w.w - 1, w.h)}>Narrower</MenuItem>
        <MenuItem keepOpen disabled={w.h >= 12} onSelect={() => resize(w, w.w, w.h + 1)}>Taller</MenuItem>
        <MenuItem keepOpen disabled={w.h <= WIDGETS[w.type].minH} onSelect={() => resize(w, w.w, w.h - 1)}>Shorter</MenuItem>
        <MenuSeparator />
        <MenuItem icon={Copy} onSelect={() => add({ ...w, id: shortId() }, w.id)}>Duplicate</MenuItem>
        <MenuItem icon={Trash2} danger onSelect={() => remove(w)}>Remove</MenuItem>
      </Menu>
    </div>
  );
  const settings = dlg?.kind === "settings" ? widgets.find((w) => w.id === dlg.id) : undefined;
  const dragged = widgets.find((w) => w.id === dragId);

  return (
    <>
      <PageHeader title={dashboard.name} eyebrow={crumb} actions={<>
        {editing && <Button size="sm" icon={Plus} onClick={() => setDlg({ kind: "add" })}>Add widget</Button>}
        {widgets.length > 0 && <Button size="sm" variant={editing ? "primary" : "secondary"} icon={editing ? Check : Pencil} onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit"}</Button>}
        <Menu label="Dashboard options" align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label="Dashboard options" {...p} />}>
          <MenuItem icon={Pencil} onSelect={() => setDlg({ kind: "rename" })}>Rename</MenuItem>
          <MenuItem icon={Copy} onSelect={async () => { const copy = await attempt(createDashboard(wid, `${dashboard.name} copy`, widgets)); if (copy) router.push(href(`dashboards/${copy}`)); }}>Duplicate</MenuItem>
          {(isAdmin || dashboard.createdBy === uid) && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setDlg({ kind: "delete" })}>Delete dashboard</MenuItem></>}
        </Menu>
      </>} />
      <p className="sr-only" aria-live="polite">{said}</p>
      <div className="@container min-h-0 flex-1 overflow-y-auto">
        {!widgets.length ? <EmptyState icon={LayoutDashboard} title="Nothing on this dashboard yet" action={<Button variant="primary" icon={Plus} onClick={() => setDlg({ kind: "add" })}>Add a widget</Button>}>Add a number, a task list or a chart. Everyone in the workspace sees the same dashboard.</EmptyState> : (
          <div className="p-4 sm:p-6">
            {editing && <p className="mb-4 text-[13px] text-ink-3">Drag a widget by its handle to move it, and by its corner to resize it. With the keyboard, focus the handle or the corner and use the arrow keys. Changes save as you go.</p>}
            <DndContext sensors={sensors} collisionDetection={underPointer} onDragStart={(e) => setDragId(String(e.active.id))} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={() => { setDragId(null); setTarget(null); }}>
              <ul ref={grid} className="grid grid-cols-1 gap-4 @3xl:grid-cols-12 @3xl:auto-rows-[4rem]">
                {widgets.map((w, i) => {
                  const size = sizing?.id === w.id ? sizing : w;
                  const Body = BODIES[w.type];
                  return (
                    <Cell key={w.id} widget={w} size={size} name={label(w)} editing={editing} target={target?.id === w.id ? target : null} sizing={sizing?.id === w.id}
                      onMoveKey={(e) => { const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key] as 1 | -1 | undefined; if (by) { e.preventDefault(); step(w, by); focusSoon(`move-${w.id}`); } }}
                      onSizeKey={sizeKey(w)} onSizeDown={sizeDrag(w)} position={`${i + 1} of ${widgets.length}`}>
                      <Body widget={w} day={day} tools={editing ? tools(w, i) : undefined} show={(title, tasks) => setDlg({ kind: "tasks", title, tasks })} setConfig={(patch) => void apply(patchConfig(w.id, patch))} />
                    </Cell>
                  );
                })}
              </ul>
              <DragOverlay dropAnimation={null}>{dragged && <div className="flex w-56 cursor-grabbing items-center gap-2 rounded-lg border border-brand bg-surface px-3 py-2 text-sm font-medium shadow-pop"><GripVertical className="size-4 text-ink-3" aria-hidden /><span className="truncate">{label(dragged)}</span></div>}</DragOverlay>
            </DndContext>
          </div>
        )}
      </div>

      {dlg?.kind === "add" && <AddWidgetDialog onClose={() => setDlg(null)} onPick={(t: WidgetType) => setDlg({ kind: "new", widget: makeWidget(t) })} />}
      {dlg?.kind === "new" && <WidgetSettings isNew widget={dlg.widget} onClose={() => setDlg(null)} onSave={(title, config) => { setDlg(null); add({ ...dlg.widget, title, config }); }} />}
      {settings && <WidgetSettings key={settings.id} widget={settings} onClose={() => setDlg(null)} onSave={(title, config) => { setDlg(null); void apply(patchWidget(settings.id, { title, config })); }} />}
      {dlg?.kind === "tasks" && <Dialog title={dlg.title} width="max-w-xl" onClose={() => setDlg(null)}><p className="mb-1 text-[13px] text-ink-3">{count(dlg.tasks.length, "task")}</p><div className="max-h-[60vh] overflow-x-hidden overflow-y-auto px-2"><TaskRows tasks={dlg.tasks} day={day} onOpen={() => setDlg(null)} /></div></Dialog>}
      {dlg?.kind === "rename" && <NameDialog title="Rename dashboard" initial={dashboard.name} submitLabel="Save" onClose={() => setDlg(null)} onSubmit={(name) => renameDashboard(wid, id, name)} />}
      {dlg?.kind === "delete" && <ConfirmDialog title={`Delete ${dashboard.name}?`} confirmLabel="Delete dashboard" onClose={() => setDlg(null)} onConfirm={async () => { await deleteDashboard(wid, id); router.push(href("dashboards")); }}>This removes the dashboard for everyone. The tasks, goals and posts it shows stay where they are. It can’t be undone.</ConfirmDialog>}
    </>
  );
}

function Cell({ widget, size, name, editing, target, sizing, position, onMoveKey, onSizeKey, onSizeDown, children }: {
  widget: Widget; size: { w: number; h: number }; name: string; editing: boolean; target: Target | null; sizing: boolean; position: string;
  onMoveKey: (e: KeyboardEvent) => void; onSizeKey: (e: KeyboardEvent) => void; onSizeDown: (e: PointerEvent<HTMLButtonElement>) => void; children: ReactNode;
}) {
  const { setNodeRef: dropRef } = useDroppable({ id: widget.id, disabled: !editing });
  const { setNodeRef: dragRef, listeners, isDragging } = useDraggable({ id: widget.id, disabled: !editing });
  return (
    <li id={`widget-${widget.id}`} ref={dropRef} style={{ "--w": `span ${size.w}`, "--h": `span ${size.h}` } as CSSProperties}
      className={cn("relative max-h-112 min-w-0 @3xl:max-h-none @3xl:[grid-column:var(--w)] @3xl:[grid-row:var(--h)]", "flex flex-col [&>section]:flex-1", editing && "pt-6", isDragging && "opacity-40", sizing && "z-10")}>
      {editing && (
        <button id={`move-${widget.id}`} type="button" ref={dragRef} {...listeners} onKeyDown={onMoveKey} aria-label={`Move ${name}, number ${position}. Use the arrow keys.`} title="Drag to move"
          className="absolute inset-x-0 top-0 flex h-6 cursor-grab touch-none items-center justify-center rounded-t-xl border border-b-0 border-line bg-sunken text-ink-3 hover:text-ink"><GripVertical className="size-4 rotate-90" aria-hidden /></button>
      )}
      {children}
      {editing && <button type="button" onPointerDown={onSizeDown} onKeyDown={onSizeKey} aria-label={`Resize ${name}: ${size.w} columns wide, ${size.h} rows tall. Use the arrow keys.`} title="Drag to resize"
        className="absolute right-0 bottom-0 hidden size-7 cursor-nwse-resize touch-none items-center justify-center rounded-br-xl text-ink-3 hover:text-ink @3xl:flex"><MoveDiagonal2 className="size-4" aria-hidden /></button>}
      {sizing && <span aria-hidden className="absolute right-8 bottom-1.5 rounded-md bg-toast px-1.5 py-0.5 text-xs text-white">{size.w} × {size.h}</span>}
      {target && <span aria-hidden className={cn("absolute z-20 rounded-full bg-sun ring-1 ring-ink/40", target.across ? cn("inset-x-0 h-1", target.after ? "-bottom-2.5" : "-top-2.5") : cn("inset-y-0 w-1", target.after ? "-right-2.5" : "-left-2.5"))} />}
    </li>
  );
}
