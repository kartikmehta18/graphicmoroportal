"use client";
import type { ReactNode, SyntheticEvent } from "react";
import { DndContext, DragOverlay, MeasuringStrategy, useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { PeoplePicker, PriorityPicker, StatusDot } from "@/components/pickers";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { setStatus, updateTask } from "@/lib/data/tasks";
import { openTask } from "@/lib/nav";
import type { CustomField, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { CardFields } from "@/features/fields/view-tools";
import { Counts, DueCell, InlineAdd, Tags } from "./bits";
import { groupId, useDragSensors, useGroupDrag, type Drop } from "./dnd";
import { groupTasks, isOverdue, planOrder, useAddTask, useTaskActions, type Group, type ViewProps } from "./model";

/** Popovers render in a portal but their events still bubble here, so keep them away from the drag listeners. */
const stop = (e: SyntheticEvent) => e.stopPropagation();

function CardBody({ task, subs, listName, day, shown, grip }: { task: Task; subs: Task[]; listName?: string; day: string; shown: CustomField[]; grip?: ReactNode }) {
  const { isDone } = useWorkspace();
  const act = useTaskActions();
  const done = isDone(task);
  return (
    <div className="group/card rounded-lg border border-line bg-surface p-2.5 hover:border-line-strong">
      {listName && <p className="truncate pr-6 text-xs text-ink-3">{listName}</p>}
      <div className="flex items-start gap-1">
        <button type="button" onClick={() => openTask(task.id)} className={cn("min-w-0 flex-1 rounded text-left text-sm leading-snug wrap-anywhere hover:underline pointer-coarse:py-1", done && "text-ink-3 line-through")}>{task.title}</button>
        {grip}
      </div>
      {(task.tags.length > 0 || task.commentCount > 0 || task.checklist.length > 0 || subs.length > 0) && <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1"><Tags tags={task.tags} max={3} /><Counts task={task} subs={subs} /></div>}
      <CardFields task={task} fields={shown} />
      <div className="mt-1 -ml-1.5 flex items-center" onMouseDown={stop} onTouchStart={stop} onKeyDown={stop}>
        <DueCell task={task} overdue={isOverdue(task, day, done)} onChange={(d) => act.due(task, d)} />
        <PriorityPicker compact={!task.priority} value={task.priority} onChange={(p) => act.priority(task, p)} />
        <span className="ml-auto"><PeoplePicker value={task.assigneeIds} onToggle={(id, name) => act.assignee(task, id, name)} /></span>
      </div>
    </div>
  );
}
function Card({ id, group, ...card }: { id: string; group: string; task: Task; subs: Task[]; listName?: string; day: string; shown: CustomField[] }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id, data: { group } });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} onMouseDown={(e) => listeners?.onMouseDown?.(e)} onTouchStart={(e) => listeners?.onTouchStart?.(e)}
      className={cn("cursor-grab touch-manipulation select-none", isDragging && "opacity-40")}>
      <CardBody {...card} grip={
        <button type="button" ref={setActivatorNodeRef} {...attributes} onKeyDown={(e) => listeners?.onKeyDown?.(e)} aria-label={`Move ${card.task.title}`} className="-mr-1 shrink-0 cursor-grab rounded text-ink-3 opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100"><GripVertical className="size-4" aria-hidden /></button>
      } />
    </li>
  );
}
function Column({ group, count, children, footer }: { group: Group; count: number; children: ReactNode; footer: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: groupId(group.key), data: { group: group.key, isGroup: true, noKeys: count > 0 } });
  return (
    <section ref={setNodeRef} aria-label={group.label} className={cn("flex max-h-full min-h-40 w-[78vw] max-w-72 shrink-0 snap-start flex-col rounded-xl bg-sunken sm:w-72", isOver && "ring-2 ring-brand/40")}>
      <h2 className="flex items-center gap-2 px-3 pt-2.5 pb-1.5 text-sm font-semibold"><StatusDot status={group.status!} /><span className="truncate">{group.label}</span><span className="font-normal text-ink-3 tabular-nums">{count}</span></h2>
      {children}
      <div className="shrink-0 p-1.5">{footer}</div>
    </section>
  );
}

export function BoardView({ scope, rows, subsOf, filters, setFilters, day, shown }: ViewProps) {
  const ws = useWorkspace();
  const { wid, tasks, lists } = ws;
  const sensors = useDragSensors();
  const add = useAddTask(scope, filters, day);
  const groups = groupTasks(rows, "status", scope.spaceId, day, ws);
  const onDrop = ({ task, from, to, others, index }: Drop) => {
    const manual = filters.sort === "manual";
    if (from === to && !manual) {
      toast("Cards are sorted, so they can’t be arranged by hand.", { action: { label: "Use manual order", run: () => setFilters({ ...filters, sort: "manual" }) } });
      return false;
    }
    const plan = manual ? planOrder(others, index, task.id) : [];
    const own = plan.find((p) => p.id === task.id);
    const extra: Partial<Task> = own ? { order: own.order } : {};
    const status = groups.find((g) => g.key === to)!.status!;
    void attempt(Promise.all([
      from === to ? updateTask(wid, task.id, extra) : setStatus(wid, task, status, extra),
      ...plan.filter((p) => p.id !== task.id).map((p) => updateTask(wid, p.id, { order: p.order })),
    ]));
    return true;
  };
  const drag = useGroupDrag(groups, tasks, onDrop);
  const nameOf = (t: Task) => (scope.listId ? undefined : lists.find((l) => l.id === t.listId)?.name);
  return (
    <div className="relative min-h-0 flex-1 snap-x snap-proximity scroll-px-3 overflow-x-auto overflow-y-hidden sm:snap-none">
      <DndContext id="board" sensors={sensors} measuring={{ droppable: { strategy: MeasuringStrategy.Always } }} {...drag.context}>
        <div className="flex h-full w-max items-start gap-3 p-3 sm:px-6 sm:py-4">
          {groups.map((g) => {
            const items = drag.itemsOf(g.key);
            return (
              <Column key={g.key} group={g} count={items.length} footer={scope.lists.length > 0 && <InlineAdd lists={scope.lists} className="w-full" onAdd={(title, listId) => add(title, listId, g.defaults!)} />}>
                <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                  <ul className="min-h-2 flex-1 space-y-2 overflow-y-auto px-2 py-0.5">{items.map(({ id, task }) => <Card key={id} id={id} group={g.key} task={task} subs={subsOf(task.id)} listName={nameOf(task)} day={day} shown={shown} />)}</ul>
                </SortableContext>
              </Column>
            );
          })}
        </div>
        <DragOverlay dropAnimation={null}>{drag.activeTask && <div className="rotate-1 rounded-lg shadow-pop"><CardBody task={drag.activeTask} subs={subsOf(drag.activeTask.id)} listName={nameOf(drag.activeTask)} day={day} shown={shown} /></div>}</DragOverlay>
      </DndContext>
    </div>
  );
}
