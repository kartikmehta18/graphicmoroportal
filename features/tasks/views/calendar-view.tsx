"use client";
import { useState, type CSSProperties } from "react";
import { DndContext, DragOverlay, pointerWithin, rectIntersection, useDraggable, useDroppable, type DragEndEvent } from "@dnd-kit/core";
import { addDays, addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { useShell } from "@/components/shell/shell-context";
import { Button, IconButton } from "@/components/ui/controls";
import { Popover } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { dayLabel, fromDay, toDay } from "@/lib/dates";
import { openTask } from "@/lib/nav";
import type { Day, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { announce, INSTRUCTIONS, useDragSensors } from "./dnd";
import { isOverdue, useTaskActions, type ViewProps } from "./model";

const TRAY = "tray";
const MAX = 3;

function ChipBody({ task, day }: { task: Task; day: Day }) {
  const { statusOf, isDone } = useWorkspace();
  const done = isDone(task);
  return (
    <>
      <StatusDot status={statusOf(task)} className="size-3.5" />
      <span className={cn("truncate", done && "text-ink-3 line-through")}>{task.title}</span>
      {isOverdue(task, day, done) && <span className="sr-only">, overdue</span>}
    </>
  );
}
const CHIP = "flex w-full min-w-0 items-center gap-1 rounded-md border border-line bg-surface px-1 text-left text-[12.5px] leading-6 hover:border-line-strong";
function Chip({ task, day }: { task: Task; day: Day }) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: task.id });
  return <button type="button" ref={setNodeRef} {...attributes} {...listeners} title={task.title} onClick={() => openTask(task.id)} className={cn(CHIP, "relative cursor-grab touch-manipulation", isDragging && "opacity-40")}><ChipBody task={task} day={day} /></button>;
}

function DayCell({ date, tasks, today, inMonth, selected, onAdd, onSelect }: { date: Date; tasks: Task[]; today: Day; inMonth: boolean; selected: boolean; onAdd: () => void; onSelect: () => void }) {
  const id = toDay(date);
  const { setNodeRef, isOver } = useDroppable({ id });
  const name = format(date, "d MMMM yyyy");
  const extra = tasks.length > MAX ? tasks.slice(MAX - 1) : [];
  return (
    <div ref={setNodeRef} data-day={id} className={cn("group/day relative flex min-h-14 min-w-0 flex-col gap-0.5 border-r border-b border-line p-1 sm:min-h-28", inMonth ? "bg-surface" : "bg-canvas", isOver && "bg-brand-soft", selected && "max-sm:bg-brand-soft")}>
      <button type="button" aria-label={`Add task on ${name}`} onClick={onAdd} className="absolute inset-0 hidden sm:block" />
      <button type="button" aria-label={`${name}, ${tasks.length} task${tasks.length === 1 ? "" : "s"}`} aria-pressed={selected} onClick={onSelect} className="absolute inset-0 sm:hidden" />
      <span aria-hidden className="pointer-events-none flex items-center justify-between">
        <span className={cn("flex size-6 items-center justify-center rounded-full text-xs tabular-nums", id === today ? "bg-brand font-bold text-on-brand" : inMonth ? "text-ink-2" : "text-ink-3")}>{date.getDate()}</span>
        <Plus className="hidden size-3.5 text-ink-3 opacity-0 group-hover/day:opacity-100 sm:block" />
      </span>
      {tasks.length > 0 && <span aria-hidden className="pointer-events-none mx-auto rounded-full bg-sunken px-2 text-xs font-medium text-ink-2 sm:hidden">{tasks.length}</span>}
      <div className="hidden flex-col gap-0.5 sm:flex">
        {tasks.slice(0, extra.length ? MAX - 1 : MAX).map((t) => <Chip key={t.id} task={t} day={today} />)}
        {extra.length > 0 && (
          <Popover label={`All tasks on ${name}`} className="w-64 p-2" trigger={(p) => <button type="button" {...p} className="relative rounded px-1 text-left text-xs text-ink-3 hover:bg-sunken hover:text-ink">{extra.length} more</button>}>
            <p className="px-1 pb-1.5 text-[13px] font-medium">{dayLabel(id)}</p>
            <div className="space-y-1">{tasks.map((t) => <button key={t.id} type="button" data-item onClick={() => openTask(t.id)} className={CHIP}><ChipBody task={t} day={today} /></button>)}</div>
          </Popover>
        )}
      </div>
    </div>
  );
}

export function CalendarView({ scope, rows, day }: ViewProps) {
  const { tasks, isDone } = useWorkspace();
  const { newTask } = useShell();
  const act = useTaskActions();
  const sensors = useDragSensors();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [picked, setPicked] = useState<Day>(day);
  const [dragging, setDragging] = useState<string | null>(null);
  const [moved, setMoved] = useState<{ id: string; due: Day | null; seen: Task[] } | null>(null);
  const dueOf = (t: Task) => (moved?.id === t.id && moved.seen === tasks ? moved.due : t.dueDate);
  const days = eachDayOfInterval({ start: startOfWeek(month, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });
  const byDay = Map.groupBy(rows, (t) => dueOf(t) ?? TRAY);
  const undated = (byDay.get(TRAY) ?? []).filter((t) => !isDone(t));
  const active = rows.find((t) => t.id === dragging);
  const create = (dueDate: Day) => newTask({ dueDate, listId: scope.listId ?? scope.lists[0]?.id });

  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    setDragging(null);
    const task = rows.find((t) => t.id === a.id);
    if (!task || !over) return;
    const due = over.id === TRAY ? null : String(over.id);
    if (due === task.dueDate) return;
    setMoved({ id: task.id, due, seen: tasks });
    void act.due(task, due, true);
  };
  const place = (id: string) => (id === TRAY ? "no date" : format(fromDay(id), "d MMMM"));
  const agenda = byDay.get(picked) ?? [];
  return (
    <div className="relative min-h-0 flex-1 overflow-y-auto p-3 sm:px-6 sm:py-4">
      <DndContext id="calendar" sensors={sensors} collisionDetection={(a) => (a.pointerCoordinates ? pointerWithin(a) : rectIntersection(a))} onDragStart={({ active: a }) => setDragging(String(a.id))} onDragCancel={() => setDragging(null)} onDragEnd={onDragEnd}
        accessibility={{ announcements: announce((id) => rows.find((t) => t.id === id)?.title ?? "task", place), screenReaderInstructions: INSTRUCTIONS }}>
        <div className="flex flex-col gap-4 xl:flex-row">
          <section aria-label="Month" className="min-w-0 flex-1">
            <div className="mb-2 flex items-center gap-1">
              <h2 className="mr-auto font-display text-base font-semibold" aria-live="polite">{format(month, "MMMM yyyy")}</h2>
              <Button size="sm" onClick={() => { setMonth(startOfMonth(new Date())); setPicked(day); }}>Today</Button>
              <IconButton icon={ChevronLeft} label="Previous month" onClick={() => setMonth(addMonths(month, -1))} />
              <IconButton icon={ChevronRight} label="Next month" onClick={() => setMonth(addMonths(month, 1))} />
            </div>
            <div className="overflow-hidden rounded-lg border-t border-l border-line">
              <div className="grid grid-cols-7">{[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} className="border-r border-b border-line bg-canvas px-1.5 text-xs leading-7 text-ink-3">{format(addDays(days[0], i), "EEE")}</span>)}</div>
              <div className="grid grid-cols-7">
                {days.map((date) => { const d = toDay(date); return <DayCell key={d} date={date} tasks={byDay.get(d) ?? []} today={day} inMonth={isSameMonth(date, month)} selected={d === picked} onAdd={() => create(d)} onSelect={() => setPicked(d)} />; })}
              </div>
            </div>
          </section>
          <section aria-label="Tasks on the chosen day" className="sm:hidden">
            <div className="mb-1.5 flex items-center justify-between"><h2 className="font-semibold">{dayLabel(picked)}</h2><Button size="sm" icon={Plus} onClick={() => create(picked)}>Add task</Button></div>
            <div className="space-y-1">{agenda.map((t) => <button key={t.id} type="button" onClick={() => openTask(t.id)} className={cn(CHIP, "text-sm! leading-9!")}><ChipBody task={t} day={day} /></button>)}</div>
            {!agenda.length && <p className="text-[13px] text-ink-3">Nothing is due this day.</p>}
          </section>
          <Tray tasks={undated} day={day} />
        </div>
        <DragOverlay dropAnimation={null}>{active && <div className={cn(CHIP, "shadow-pop")} style={{ maxWidth: 220 } as CSSProperties}><ChipBody task={active} day={day} /></div>}</DragOverlay>
      </DndContext>
    </div>
  );
}
function Tray({ tasks, day }: { tasks: Task[]; day: Day }) {
  const { setNodeRef, isOver } = useDroppable({ id: TRAY });
  return (
    <section ref={setNodeRef} aria-label="No date" className={cn("rounded-lg bg-sunken p-2.5 xl:w-56 xl:shrink-0", isOver && "ring-2 ring-brand/40")}>
      <h2 className="mb-1.5 text-[13px] font-semibold">No date <span className="font-normal text-ink-3 tabular-nums">{tasks.length}</span></h2>
      {tasks.length ? <div className="grid grid-cols-1 gap-1 sm:grid-cols-3 xl:max-h-[70vh] xl:grid-cols-1 xl:overflow-y-auto">{tasks.map((t) => <Chip key={t.id} task={t} day={day} />)}</div>
        : <p className="text-[13px] text-ink-3">Every open task has a due date. Drag one here to remove its date.</p>}
    </section>
  );
}
