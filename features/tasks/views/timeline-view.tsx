"use client";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { addMonths, eachDayOfInterval, endOfMonth, format, getDaysInMonth, startOfMonth } from "date-fns";
import { Check, Link2 } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { Button, EmptyState, Tabs } from "@/components/ui/controls";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { dayLabel, daysBetween, fromDay, shiftDay, toDay } from "@/lib/dates";
import { openTask } from "@/lib/nav";
import type { Day, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { saveDates, useTaskActions, type ViewProps } from "./model";

type Zoom = "week" | "month";
type Mode = "move" | "start" | "end";
type Dated = Pick<Task, "startDate" | "dueDate">;
const WIDTH: Record<Zoom, number> = { week: 40, month: 13 };
const ROW = 36;
const NAMES = "w-32 sm:w-56";

const span = (t: Dated) => {
  const e = (t.dueDate ?? t.startDate)!;
  const s = t.startDate && t.startDate <= e ? t.startDate : e;
  return { s, e };
};
/** New dates after moving a bar or one of its ends by n days. Ends cannot cross. */
function shifted(t: Dated, mode: Mode, n: number): Dated {
  if (mode === "move") return { startDate: t.startDate && shiftDay(t.startDate, n), dueDate: t.dueDate && shiftDay(t.dueDate, n) };
  const { s, e } = span(t);
  if (mode === "start") { const d = shiftDay(s, n); return { startDate: d > e ? e : d, dueDate: e }; }
  const d = shiftDay(e, n);
  return { startDate: s, dueDate: d < s ? s : d };
}

export function TimelineView({ rows, day }: ViewProps) {
  const { wid, tasks, statusOf, isDone } = useWorkspace();
  const act = useTaskActions();
  const [zoom, setZoom] = useState<Zoom>("week");
  const [drag, setDrag] = useState<{ id: string; mode: Mode; x: number; n: number; seen: Task[] | null } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const wasDragged = useRef(false);
  const w = WIDTH[zoom];

  const dated = rows.filter((t) => t.startDate || t.dueDate);
  const undated = rows.filter((t) => !t.startDate && !t.dueDate && !isDone(t));
  const all = dated.flatMap((t) => { const { s, e } = span(t); return [s, e]; });
  // A typo such as the year 2062 should not draw thousands of columns.
  const low = [day, ...all.filter((d) => d > shiftDay(day, -365))].sort()[0];
  const high = [day, ...all.filter((d) => d < shiftDay(day, 730))].sort().at(-1)!;
  const first = startOfMonth(addMonths(fromDay(low), -1));
  const from = toDay(first);
  const days = eachDayOfInterval({ start: first, end: endOfMonth(addMonths(fromDay(high), 2)) });
  const months = days.filter((d) => d.getDate() === 1);
  const width = days.length * w;
  const xOf = (d: Day) => daysBetween(from, d) * w;

  const live = drag && (drag.seen === null || drag.seen === tasks) ? drag : null;
  const datesOf = (t: Task): Dated => (live?.id === t.id ? shifted(t, live.mode, live.n) : t);
  const lanes = new Map(dated.map((t, i) => { const { s, e } = span(datesOf(t)); return [t.id, { t, left: xOf(s), right: xOf(e) + w, y: i * ROW + ROW / 2 }]; }));
  const links = [...lanes.values()].flatMap((b) => b.t.blockedBy.flatMap((id) => { const a = lanes.get(id); return a ? [{ key: `${id}-${b.t.id}`, a, b, late: a.right > b.left && !isDone(a.t) }] : []; }));

  const toToday = () => {
    const el = box.current;
    if (el) el.scrollLeft = daysBetween(from, day) * w - (el.clientWidth - (names.current?.offsetWidth ?? 0)) / 3;
  };
  const center = useRef(toToday);
  useLayoutEffect(() => { center.current = toToday; });
  useLayoutEffect(() => { center.current(); }, [zoom]);

  const save = (t: Task, mode: Mode, n: number) => { const d = shifted(t, mode, n); return attempt(saveDates(wid, t, d.startDate, d.dueDate)); };
  const down = (t: Task, mode: Mode) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    wasDragged.current = false;
    setDrag({ id: t.id, mode, x: e.clientX, n: 0, seen: null });
  };
  const movePointer = (e: PointerEvent) => {
    if (!drag || drag.seen) return;
    const n = Math.round((e.clientX - drag.x) / w);
    if (Math.abs(e.clientX - drag.x) > 4) wasDragged.current = true;
    if (n !== drag.n) setDrag({ ...drag, n });
  };
  const up = (t: Task) => () => {
    if (!drag || drag.seen) return;
    if (!drag.n) return setDrag(null);
    setDrag({ ...drag, seen: tasks });
    void save(t, drag.mode, drag.n);
  };
  const keys = (t: Task, mode: Mode) => (e: KeyboardEvent) => {
    const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!n) return;
    e.preventDefault();
    e.stopPropagation();
    void save(t, mode, n);
  };
  const pointer = (t: Task, mode: Mode) => ({ onPointerDown: down(t, mode), onPointerMove: movePointer, onPointerUp: up(t), onPointerCancel: () => setDrag(null), onKeyDown: keys(t, mode) });

  if (!rows.length) return <EmptyState title="Nothing to plan yet">Add a task with a start or due date and it shows up here as a bar.</EmptyState>;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 sm:px-6">
        <Tabs label="Zoom" value={zoom} onChange={setZoom} items={[{ id: "week", label: "Weeks" }, { id: "month", label: "Months" }]} />
        <Button size="sm" onClick={toToday}>Go to today</Button>
        <p className="hidden text-xs text-ink-3 md:block">Drag a bar to move it, or its ends to change the length.</p>
      </div>
      <div ref={box} className="relative min-h-0 flex-1 overflow-auto border-t border-line bg-surface">
        <div className="relative w-max min-w-full">
          <div className="sticky top-0 z-20 flex h-12 border-b border-line bg-surface">
            <div ref={names} className={cn("sticky left-0 z-10 flex shrink-0 items-end border-r border-line bg-surface px-3 pb-1 text-xs text-ink-3", NAMES)}>Task</div>
            <div className="relative" style={{ width }}>
              {months.map((m) => <span key={m.getTime()} className="absolute top-0 border-l border-line-strong text-xs leading-6 font-medium whitespace-nowrap" style={{ left: xOf(toDay(m)), width: getDaysInMonth(m) * w }}><span className="sticky left-32 inline-block px-1.5 sm:left-56">{format(m, "MMMM yyyy")}</span></span>)}
              {days.map((d, i) => (zoom === "week" || d.getDay() === 1) && (
                <span key={i} className="absolute bottom-0 text-center text-[11px] leading-6 text-ink-3 tabular-nums" style={{ left: i * w, width: zoom === "week" ? w : w * 7, textAlign: zoom === "week" ? "center" : "left" }}>
                  <span className={cn(toDay(d) === day && "rounded bg-sun px-1 font-bold text-[#2b1b00]")}>{zoom === "week" ? format(d, "EEEEE d") : d.getDate()}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="relative">
            <div aria-hidden className={cn("pointer-events-none absolute inset-y-0 right-0 flex", "left-32 sm:left-56")}>
              {days.map((d, i) => <span key={i} className={cn("h-full shrink-0", (d.getDay() === 0 || d.getDay() === 6) && "bg-canvas", d.getDay() === 1 && "border-l border-line")} style={{ width: w }} />)}
              <span className="absolute inset-y-0 w-0.5 bg-sun" style={{ left: xOf(day) + w / 2 }} />
            </div>
            <ul>
              {dated.map((t) => {
                const bar = lanes.get(t.id)!;
                const status = statusOf(t);
                const now = span(datesOf(t));
                const when = now.s === now.e ? dayLabel(now.e) : `${dayLabel(now.s)} to ${dayLabel(now.e)}`;
                const end = "absolute inset-y-0 w-2 cursor-ew-resize touch-none rounded bg-ink/0 hover:bg-ink/25 focus-visible:bg-ink/25";
                return (
                  <li key={t.id} className="flex border-b border-line/60" style={{ height: ROW }}>
                    <div className={cn("sticky left-0 z-10 flex shrink-0 items-center gap-1.5 border-r border-line bg-surface px-3", NAMES)}>
                      <StatusDot status={status} />
                      <button type="button" onClick={() => openTask(t.id)} title={t.title} className="min-w-0 truncate text-left text-[13px] hover:underline pointer-coarse:py-1.5">{t.title}</button>
                    </div>
                    <div className="relative" style={{ width }}>
                      <div className={cn("group/bar absolute top-1 h-7", live?.id === t.id && "z-10")} style={{ left: bar.left + 1, width: bar.right - bar.left - 2 }}>
                        <button type="button" {...pointer(t, "move")} onClick={() => { if (!wasDragged.current) openTask(t.id); wasDragged.current = false; }} title={`${t.title}: ${when}`}
                          aria-label={`${t.title}, ${status.name}, ${when}. Left and right arrows move it by a day.`}
                          className="flex size-full cursor-grab touch-pan-y items-center gap-1 overflow-hidden rounded-md border px-2 text-left text-xs whitespace-nowrap text-ink select-none"
                          style={{ background: `color-mix(in srgb, ${status.color} 24%, var(--surface))`, borderColor: status.color }}>
                          {bar.right - bar.left >= 40 && <>{isDone(t) && <Check className="size-3 shrink-0" aria-hidden />}<span className="truncate">{live?.id === t.id ? when : t.title}</span></>}
                        </button>
                        <button type="button" {...pointer(t, "start")} aria-label={`Start of ${t.title}, ${dayLabel(now.s)}. Left and right arrows change it.`} className={cn(end, "left-0")} />
                        <button type="button" {...pointer(t, "end")} aria-label={`End of ${t.title}, ${dayLabel(now.e)}. Left and right arrows change it.`} className={cn(end, "right-0")} />
                      </div>
                    </div>
                  </li>
                );
              })}
              {undated.map((t) => (
                <li key={t.id} className="flex border-b border-line/60" style={{ height: ROW }}>
                  <div className={cn("sticky left-0 z-10 flex shrink-0 items-center gap-1.5 border-r border-line bg-surface px-3", NAMES)}>
                    <StatusDot status={statusOf(t)} /><button type="button" onClick={() => openTask(t.id)} title={t.title} className="min-w-0 truncate text-left text-[13px] hover:underline pointer-coarse:py-1.5">{t.title}</button>
                  </div>
                  <button type="button" aria-label={`Set a due date for ${t.title}. From the keyboard this picks today.`} className="relative text-left hover:bg-brand-soft/50" style={{ width }}
                    onClick={(e) => act.due(t, e.detail === 0 ? day : shiftDay(from, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / w)))}>
                    <span className="sticky left-36 inline-block px-2 text-xs text-ink-3 sm:left-60">No dates. Click a day to set when it is due.</span>
                  </button>
                </li>
              ))}
            </ul>
            <svg className="pointer-events-none absolute top-0 left-32 z-[5] sm:left-56" width={width} height={dated.length * ROW} role="img" aria-label={`${links.length} dependencies`}>
              <defs>{["line", "late"].map((k) => <marker key={k} id={`tip-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8Z" fill={k === "late" ? "var(--danger)" : "var(--ink-3)"} /></marker>)}</defs>
              {links.map(({ key, a, b, late }) => {
                const out = a.right + 8;
                const into = b.left - 8;
                const mid = a.y + (b.y > a.y ? ROW / 2 : -ROW / 2);
                const d = out <= into ? `M${a.right} ${a.y}H${out}V${b.y}H${b.left}` : `M${a.right} ${a.y}H${out}V${mid}H${into}V${b.y}H${b.left}`;
                return <path key={key} data-link={late ? "late" : "ok"} d={d} fill="none" stroke={late ? "var(--danger)" : "var(--ink-3)"} strokeWidth="1.5" strokeDasharray={late ? "4 3" : undefined} markerEnd={`url(#tip-${late ? "late" : "line"})`} />;
              })}
            </svg>
          </div>
        </div>
      </div>
      {links.some((l) => l.late) && <p className="flex shrink-0 items-center gap-1.5 border-t border-line bg-surface px-3 py-1.5 text-xs text-danger sm:px-6"><Link2 className="size-3.5" aria-hidden />Dashed lines mark tasks that start before the task they wait for is due to finish.</p>}
    </div>
  );
}
