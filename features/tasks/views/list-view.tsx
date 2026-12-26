"use client";
import { useState, type ReactNode } from "react";
import { DndContext, DragOverlay, MeasuringStrategy, useDroppable, type DraggableAttributes, type DraggableSyntheticListeners } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronRight, Flag, GripVertical } from "lucide-react";
import { PeoplePicker, PriorityPicker, StatusDot, StatusPicker } from "@/components/pickers";
import { Avatar } from "@/components/ui/avatar";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { priorityOf } from "@/lib/constants";
import { setStatus, toggleAssignee, updateTask } from "@/lib/data/tasks";
import { openTask } from "@/lib/nav";
import type { CustomField, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { setFieldValue } from "@/lib/data/fields";
import { fieldBy } from "@/features/fields/model";
import { OptionDot } from "@/features/fields/field-editor";
import { FieldCells, FieldHeads, listWidth } from "@/features/fields/view-tools";
import { Counts, DueCell, InlineAdd, Tags } from "./bits";
import { BulkBar } from "./bulk-bar";
import { groupId, useDragSensors, useGroupDrag, type Drop } from "./dnd";
import { DONE_GROUP, firstDone, firstOpen, groupTasks, isOverdue, matches, NONE, planOrder, saveDue, savePriority, useAddTask, useTaskActions, type Group, type GroupBy, type ViewProps } from "./model";

const CELLS = "flex items-center gap-1 sm:gap-0 [&>*]:sm:shrink-0";
const COL = { who: "sm:w-24", due: "sm:w-24", priority: "sm:w-24" };

interface RowProps {
  task: Task; subs?: Task[]; listName?: string; day: string; shown: CustomField[]; expanded?: boolean; onExpand?: () => void;
  selected?: boolean; anySelected?: boolean; onSelect?: () => void;
  handle?: ReactNode;
}
function RowBody({ task, subs, listName, day, shown, expanded, onExpand, selected, anySelected, onSelect, handle }: RowProps) {
  const { statusesOf, statusOf, isDone } = useWorkspace();
  const act = useTaskActions();
  const done = isDone(task);
  const quiet = "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100";
  return (
    <div className={cn("group/row flex flex-col border-b border-line py-0.5 pr-2 sm:min-h-9 sm:flex-row sm:items-center", selected ? "bg-brand-soft" : "bg-surface hover:bg-canvas")}>
      <div className={cn("flex min-w-0 flex-1 items-center gap-1 pl-1", shown.length > 0 && "bg-inherit sm:sticky sm:left-0 sm:z-[1]")}>
        <span className="flex w-5 shrink-0 justify-center">{handle}</span>
        <span className="flex w-5 shrink-0 justify-center">{onSelect && <input type="checkbox" checked={!!selected} onChange={onSelect} aria-label={`Select ${task.title}`} className={cn("size-3.5 accent-(--brand)", !anySelected && quiet)} />}</span>
        <span className="flex w-5 shrink-0 justify-center">
          {onExpand && <button type="button" aria-expanded={expanded} aria-label={`${expanded ? "Hide" : "Show"} subtasks of ${task.title}`} title={subs?.length ? "Subtasks" : "Add subtasks"} onClick={onExpand} className={cn("tap rounded p-0.5 text-ink-3 hover:bg-sunken hover:text-ink", !subs?.length && !expanded && quiet)}>{expanded ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}</button>}
        </span>
        <StatusPicker compact value={statusOf(task)} statuses={statusesOf(task.spaceId)} onChange={(s) => act.status(task, s)} />
        <button type="button" onClick={() => openTask(task.id)} className={cn("min-w-0 truncate rounded text-left text-sm hover:underline pointer-coarse:py-1.5", done && "text-ink-3 line-through")}>{task.title}</button>
        <span className="ml-1.5 flex min-w-0 shrink-0 items-center gap-2"><span className="hidden md:inline-flex"><Tags tags={task.tags} /></span><Counts task={task} subs={subs} /></span>
        {listName && <span className="ml-auto hidden max-w-36 truncate pl-2 text-xs text-ink-3 lg:inline">{listName}</span>}
      </div>
      <div className={cn(CELLS, "pl-[6.25rem] sm:pl-0", shown.length > 0 && "max-sm:flex-wrap")}>
        <span className={COL.who}><PeoplePicker value={task.assigneeIds} onToggle={(id, name) => act.assignee(task, id, name)} /></span>
        <span className={COL.due}><DueCell task={task} overdue={isOverdue(task, day, done)} onChange={(d) => act.due(task, d)} /></span>
        <span className={COL.priority}><PriorityPicker compact={!task.priority} value={task.priority} onChange={(p) => act.priority(task, p)} /></span>
        <FieldCells task={task} fields={shown} />
      </div>
    </div>
  );
}

const Grip = ({ title, bind, attributes, listeners }: { title: string; bind?: (el: HTMLElement | null) => void; attributes?: DraggableAttributes; listeners?: DraggableSyntheticListeners }) => (
  <button type="button" ref={bind} {...attributes} {...listeners} aria-label={`Move ${title}`} className="tap cursor-grab touch-manipulation rounded p-0.5 text-ink-3 opacity-0 group-hover/row:opacity-100 hover:text-ink focus-visible:opacity-100 pointer-coarse:opacity-100"><GripVertical className="size-4" aria-hidden /></button>
);

function SortableRow({ id, group, children, ...row }: RowProps & { id: string; group: string; children?: ReactNode }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id, data: { group } });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && "opacity-40")}>
      <RowBody {...row} handle={<Grip title={row.task.title} bind={setActivatorNodeRef} attributes={attributes} listeners={listeners} />} />
      {children}
    </li>
  );
}

function GroupSection({ group, count, open, onToggle, empty, children }: { group: Group; count: number; open: boolean; onToggle: () => void; empty: boolean; children: ReactNode }) {
  const { person } = useWorkspace();
  const { setNodeRef, isOver } = useDroppable({ id: groupId(group.key), data: { group: group.key, isGroup: true, noKeys: !empty } });
  const p = priorityOf(group.priority ?? null);
  return (
    <section ref={setNodeRef} aria-label={group.label} className={cn("rounded-lg", isOver && "ring-2 ring-brand/40")}>
      <h2 className="w-fit sm:sticky sm:left-0">
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex h-9 items-center gap-2 rounded-md px-1.5 text-sm font-semibold hover:bg-sunken">
          {open ? <ChevronDown className="size-4 text-ink-3" aria-hidden /> : <ChevronRight className="size-4 text-ink-3" aria-hidden />}
          {group.status && <StatusDot status={group.status} />}
          {group.personId && <Avatar person={person(group.personId)} size="xs" />}
          {group.color && <OptionDot color={group.color} />}
          {p && <Flag className="size-3.5" style={{ color: p.color, fill: p.color }} aria-hidden />}
          {group.label}<span className="font-normal text-ink-3 tabular-nums">{count}</span>
        </button>
      </h2>
      {children}
    </section>
  );
}

export function ListView({ scope, rows, subsOf, filters, setFilters, day, shown: columns, by }: ViewProps & { by: GroupBy }) {
  const ws = useWorkspace();
  const { wid, tasks, lists, isDone, statusesOf } = ws;
  const sensors = useDragSensors();
  const add = useAddTask(scope, filters, day);
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const groups = groupTasks(rows, by, scope.spaceId, day, ws, scope.fields);
  const field = fieldBy(scope.fields, by);
  const chosen = rows.filter((t) => picked.has(t.id));

  const move = async (t: Task, from: string, to: string, extra: Partial<Task>) => {
    const all = statusesOf(scope.spaceId);
    if (by === "status") return setStatus(wid, t, all.find((s) => s.id === to)!, extra);
    if (to === DONE_GROUP) return setStatus(wid, t, firstDone(all)!, extra);
    if (from === DONE_GROUP) await setStatus(wid, t, firstOpen(all));
    if (field) return setFieldValue(wid, t.id, field.id, to === NONE ? null : to, to === NONE ? `cleared ${field.name}` : `set ${field.name} to ${field.options.find((o) => o.id === to)?.label ?? "a choice"}`, extra);
    if (by === "priority") return savePriority(wid, t, to === NONE ? null : (to as Task["priority"]), extra);
    if (by === "due") return saveDue(wid, t, to === NONE ? null : day, false, extra);
    if (to !== NONE && !t.assigneeIds.includes(to)) await toggleAssignee(wid, t, to, ws.person(to).name);
    const leaving = to === NONE ? t.assigneeIds : t.assigneeIds.filter((x) => x === from);
    for (const id of leaving) await toggleAssignee(wid, t, id, ws.person(id).name);
    if (extra.order !== undefined) await updateTask(wid, t.id, extra);
  };
  const onDrop = ({ task, from, to, others, index }: Drop) => {
    const manual = filters.sort === "manual";
    if (from === to && !manual) {
      toast("Tasks are sorted, so they can’t be arranged by hand.", { action: { label: "Use manual order", run: () => setFilters({ ...filters, sort: "manual" }) } });
      return false;
    }
    if (by === "due" && from !== to && !["today", NONE, DONE_GROUP].includes(to)) {
      toast("Pick an exact date for this one in its due date column.");
      return false;
    }
    const plan = manual ? planOrder(others, index, task.id) : [];
    const own = plan.find((p) => p.id === task.id);
    const extra: Partial<Task> = own ? { order: own.order } : {};
    void attempt(Promise.all([
      from === to ? updateTask(wid, task.id, extra) : move(task, from, to, extra),
      ...plan.filter((p) => p.id !== task.id).map((p) => updateTask(wid, p.id, { order: p.order })),
    ]));
    return true;
  };
  const drag = useGroupDrag(groups, tasks, onDrop);
  const shown = groups.filter((g) => g.tasks.length || drag.activeId || (by === "status" ? filters.completed || g.status!.kind !== "done" : g.defaults && by !== "due"));
  const nameOf = (t: Task) => (scope.listId ? undefined : lists.find((l) => l.id === t.listId)?.name);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1 overflow-auto px-2 pb-8 sm:px-4">
        <div style={listWidth(columns.length)} className={cn(columns.length > 0 && "sm:min-w-(--list-w)")}>
        <div aria-hidden className="sticky top-0 z-10 hidden justify-end border-b border-line bg-canvas pr-2 text-xs leading-7 text-ink-3 sm:flex"><span className={COL.who}>Assignees</span><span className={COL.due}>Due</span><span className={COL.priority}>Priority</span><FieldHeads fields={columns} /></div>
        <DndContext id="list" sensors={sensors} measuring={{ droppable: { strategy: MeasuringStrategy.Always } }} {...drag.context}>
          <div className="space-y-3 pt-2">
            {shown.map((g) => {
              const items = drag.itemsOf(g.key);
              const open = !(folded[g.key] ?? (g.key === DONE_GROUP || g.status?.kind === "done"));
              const visible = open ? items : items.filter((i) => i.id === drag.activeId);
              return (
                <GroupSection key={g.key} group={g} count={items.length} open={open} empty={!visible.length} onToggle={() => setFolded({ ...folded, [g.key]: open })}>
                  <SortableContext items={visible.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                    {visible.length > 0 && (
                      <ul className="border-t border-line">
                        {visible.map(({ id, task }) => {
                          const subs = subsOf(task.id);
                          const onlySubs = !matches(task, filters, day, isDone(task), scope.fields);
                          const isOpen = opened[task.id] ?? onlySubs;
                          return (
                            <SortableRow key={id} id={id} group={g.key} task={task} subs={subs} listName={nameOf(task)} day={day} shown={columns} expanded={isOpen}
                              onExpand={() => setOpened({ ...opened, [task.id]: !isOpen })} selected={picked.has(task.id)} anySelected={chosen.length > 0}
                              onSelect={() => { const next = new Set(picked); if (!next.delete(task.id)) next.add(task.id); setPicked(next); }}>
                              {isOpen && (
                                <div className="border-b border-line bg-surface pl-5 sm:pl-8">
                                  {subs.length > 0 && <ul aria-label={`Subtasks of ${task.title}`} className="border-l border-line">{subs.map((s) => <li key={s.id}><RowBody task={s} day={day} shown={columns} /></li>)}</ul>}
                                  <InlineAdd label="Add subtask" placeholder="Subtask title" lists={[]} className="ml-14 py-0.5" onAdd={(title) => add(title, task.listId, { parentId: task.id })} />
                                </div>
                              )}
                            </SortableRow>
                          );
                        })}
                      </ul>
                    )}
                  </SortableContext>
                  {open && g.defaults && scope.lists.length > 0 && <InlineAdd lists={scope.lists} className="ml-6 py-0.5" onAdd={(title, listId) => add(title, listId, g.defaults!)} />}
                </GroupSection>
              );
            })}
          </div>
          <DragOverlay dropAnimation={null}>{drag.activeTask && <div className="overflow-hidden rounded-lg border border-line-strong shadow-pop"><RowBody task={drag.activeTask} day={day} shown={columns} handle={<GripVertical className="size-4 text-ink-3" aria-hidden />} /></div>}</DragOverlay>
        </DndContext>
        </div>
      </div>
      {chosen.length > 0 && <BulkBar tasks={chosen} all={rows} subsOf={subsOf} onSelect={(ids) => setPicked(new Set(ids))} />}
    </div>
  );
}
