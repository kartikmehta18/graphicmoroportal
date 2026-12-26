"use client";
import { useMemo, useSyncExternalStore } from "react";
import { format } from "date-fns";
import { toast, attempt } from "@/components/ui/toast";
import { PRIORITIES, priorityOf } from "@/lib/constants";
import { createTask, setStatus, toggleAssignee, updateTask, type NewTask } from "@/lib/data/tasks";
import { daysBetween, fromDay, shiftDay, toDay } from "@/lib/dates";
import type { CustomField, Day, Priority, Status, Task, TaskList } from "@/lib/types";
import { useWorkspace, type WorkspaceState } from "@/lib/workspace-context";
import { byField, DESC, fieldBy, passesFields, valueOf } from "@/features/fields/model";

export type View = "overview" | "list" | "board" | "calendar" | "timeline";
export type GroupBy = "status" | "assignee" | "priority" | "due" | `field:${string}`;
export type SortBy = "manual" | "due" | "priority" | "title" | "newest" | `field:${string}`;
export type DueFilter = "overdue" | "today" | "week" | "none";
export const NONE = "none";

export interface Scope { spaceId: string; listId: string | null; lists: TaskList[]; /** Custom fields its tasks have. */ fields?: CustomField[] }
export interface Filters { text: string; who: string[]; priority: string[]; tags: string[]; due: DueFilter | null; completed: boolean; sort: SortBy; /** Custom field id -> picked values. */ fields: Record<string, string[]> }
export const NO_FILTERS: Filters = { text: "", who: [], priority: [], tags: [], due: null, completed: true, sort: "manual", fields: {} };
/** How many filters are narrowing the view. Sorting does not count. */
export const filterCount = (f: Filters) => [f.text.trim(), f.who.length, f.priority.length, f.tags.length, f.due, !f.completed, ...Object.values(f.fields).map((v) => v.length)].filter(Boolean).length;

export interface ViewProps {
  scope: Scope;
  /** Top-level tasks after filters and sorting. */
  rows: Task[];
  subsOf: (id: string) => Task[];
  filters: Filters;
  setFilters: (f: Filters) => void;
  day: Day;
  /** Custom fields picked to show in this view. */
  shown: CustomField[];
}

const everyFewSeconds = (cb: () => void) => { const t = setInterval(cb, 15_000); return () => clearInterval(t); };
/** Current minute as epoch ms; re-renders when it changes. */
export const useMinute = () => useSyncExternalStore(everyFewSeconds, () => Math.floor(Date.now() / 60_000) * 60_000, () => 0);
export const useToday = (): Day => useSyncExternalStore(everyFewSeconds, () => toDay(Date.now()), () => "");

export const isOverdue = (t: Task, day: Day, done: boolean) => !done && !!t.dueDate && t.dueDate < day;

const anyOf = (picked: string[], has: string[]) => !picked.length || (has.length ? has.some((x) => picked.includes(x)) : picked.includes(NONE));
/** Everything except the "completed" switch, which hides whole tasks rather than narrowing them. */
export function matches(t: Task, f: Filters, day: Day, done: boolean, fields?: CustomField[]) {
  const text = f.text.trim().toLowerCase();
  if (text && !`${t.title} ${t.tags.join(" ")}`.toLowerCase().includes(text)) return false;
  if (!anyOf(f.who, t.assigneeIds) || !anyOf(f.priority, t.priority ? [t.priority] : []) || !anyOf(f.tags, t.tags) || !passesFields(t, f.fields, fields)) return false;
  if (f.due === "overdue") return isOverdue(t, day, done);
  if (f.due === "today") return t.dueDate === day;
  if (f.due === "week") return !!t.dueDate && t.dueDate >= day && t.dueDate <= shiftDay(day, 6);
  if (f.due === "none") return !t.dueDate;
  return true;
}
const rank = (p: Priority | null) => priorityOf(p)?.rank ?? 9;
const SORTS: Record<string, (a: Task, b: Task) => number> = {
  due: (a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
  priority: (a, b) => rank(a.priority) - rank(b.priority),
  title: (a, b) => a.title.localeCompare(b.title),
  newest: (a, b) => b.createdAt - a.createdAt,
};

export function useTaskRows(scope: Scope, f: Filters, day: Day) {
  const { tasks, isDone, person } = useWorkspace();
  const { spaceId, listId, fields } = scope;
  const tree = useMemo(() => {
    const ids = new Set(tasks.map((t) => t.id));
    const subs = new Map<string, Task[]>();
    const top: Task[] = [];
    for (const t of tasks) {
      if (t.parentId && ids.has(t.parentId)) subs.set(t.parentId, [...(subs.get(t.parentId) ?? []), t]);
      else if (listId ? t.listId === listId : t.spaceId === spaceId) top.push(t);
    }
    return { subs, top };
  }, [tasks, spaceId, listId]);
  const subsOf = (id: string) => tree.subs.get(id) ?? [];
  const ok = (t: Task) => matches(t, f, day, isDone(t), fields);
  const rows = tree.top.filter((t) => (f.completed || !isDone(t)) && (ok(t) || subsOf(t.id).some(ok)));
  const sortField = fieldBy(fields, f.sort);
  const compare = sortField ? byField(sortField, f.sort.endsWith(DESC), person) : SORTS[f.sort];
  if (compare) rows.sort(compare);
  return { rows, subsOf, total: tree.top.length, tags: [...new Set([...tree.top, ...tree.top.flatMap((t) => subsOf(t.id))].flatMap((t) => t.tags))].sort() };
}

export interface Group { key: string; label: string; status?: Status; personId?: string; priority?: Priority; color?: string; tasks: Task[]; /** Values a task added here starts with; null hides "Add task". */ defaults: Partial<NewTask> | null }
export const DONE_GROUP = "completed";
export const firstOpen = (s: Status[]) => s.find((x) => x.kind === "open") ?? s[0];
export const firstDone = (s: Status[]) => s.find((x) => x.kind === "done");

export function groupTasks(rows: Task[], by: GroupBy, spaceId: string, day: Day, w: Pick<WorkspaceState, "statusesOf" | "statusOf" | "isDone" | "person">, fields?: CustomField[]): Group[] {
  if (by === "status") {
    return w.statusesOf(spaceId).map((s) => ({ key: s.id, label: s.name, status: s, tasks: rows.filter((t) => w.statusOf(t).id === s.id), defaults: { statusId: s.id } }));
  }
  const open = rows.filter((t) => !w.isDone(t));
  const done = rows.filter((t) => w.isDone(t));
  const pick = (key: string, label: string, test: (t: Task) => boolean, defaults: Group["defaults"], more: Partial<Group> = {}): Group => ({ key, label, tasks: open.filter(test), defaults, ...more });
  let groups: Group[];
  const field = fieldBy(fields, by);
  if (field) {
    groups = [...field.options.map((o) => pick(o.id, o.label, (t) => valueOf(t, field) === o.id, { custom: { [field.id]: o.id } }, { color: o.color })), pick(NONE, `No ${field.name}`, (t) => valueOf(t, field) === null, {})];
  } else if (by === "priority") {
    groups = [...PRIORITIES.map((p) => pick(p.id, p.label, (t) => t.priority === p.id, { priority: p.id }, { priority: p.id })), pick(NONE, "No priority", (t) => !t.priority, {})];
  } else if (by === "assignee") {
    const people = [...new Set(open.flatMap((t) => t.assigneeIds))].map(w.person).sort((a, b) => a.name.localeCompare(b.name));
    groups = [...people.map((p) => pick(p.id, p.name, (t) => t.assigneeIds.includes(p.id), { assigneeIds: [p.id] }, { personId: p.id })), pick(NONE, "Unassigned", (t) => !t.assigneeIds.length, {})];
  } else {
    const week = shiftDay(day, 7);
    groups = [
      pick("overdue", "Overdue", (t) => !!t.dueDate && t.dueDate < day, null),
      pick("today", "Today", (t) => t.dueDate === day, { dueDate: day }),
      pick("week", "Next 7 days", (t) => !!t.dueDate && t.dueDate > day && t.dueDate <= week, null),
      pick("later", "Later", (t) => !!t.dueDate && t.dueDate > week, null),
      pick(NONE, "No date", (t) => !t.dueDate, {}),
    ];
  }
  return done.length ? [...groups, { key: DONE_GROUP, label: "Completed", tasks: done, defaults: null }] : groups;
}

/** Order values that put `id` at `index` among `others`. One write normally; respaces the group when there is no gap left. */
export function planOrder(others: Pick<Task, "id" | "order">[], index: number, id: string): { id: string; order: number }[] {
  const before = others[index - 1]?.order;
  const after = others[index]?.order;
  if (before === undefined && after === undefined) return [];
  const mid = before === undefined ? after! - 1000 : after === undefined ? before + 1000 : (before + after) / 2;
  if ((before === undefined || mid > before) && (after === undefined || mid < after)) return [{ id, order: mid }];
  const ids = others.map((t) => t.id);
  ids.splice(index, 0, id);
  const end = others[others.length - 1].order;
  return ids.map((x, i) => ({ id: x, order: end - (ids.length - 1 - i) * 1000 }));
}

/** A due date never ends up before the start date. With `shift`, the start moves along and keeps the length. */
export function duePatch(t: Task, due: Day | null, shift = false): Partial<Task> {
  if (!due || !t.startDate) return { dueDate: due };
  const start = shift && t.dueDate ? shiftDay(t.startDate, daysBetween(t.dueDate, due)) : t.startDate;
  return { dueDate: due, startDate: start > due ? due : start };
}
const longDay = (d: Day) => format(fromDay(d), "d MMM yyyy");
export const saveDue = (wid: string, t: Task, due: Day | null, shift = false, extra: Partial<Task> = {}) =>
  updateTask(wid, t.id, { ...duePatch(t, due, shift), ...extra }, due === t.dueDate ? undefined : due ? `set the due date to ${longDay(due)}` : "removed the due date");
export const savePriority = (wid: string, t: Task, p: Priority | null, extra: Partial<Task> = {}) =>
  updateTask(wid, t.id, { priority: p, ...extra }, p === t.priority ? undefined : p ? `changed priority to ${priorityOf(p)!.label}` : "removed the priority");
export const saveDates = (wid: string, t: Task, startDate: Day | null, dueDate: Day | null) =>
  updateTask(wid, t.id, { startDate, dueDate }, `changed the dates to ${[startDate, dueDate].filter((d) => d !== null).map(longDay).join(" – ")}`);

/** Row-level edits. Each one reports its own failure. */
export function useTaskActions() {
  const { wid, statusesOf, isDone, statusOf } = useWorkspace();
  return {
    status: (t: Task, s: Status) => attempt(setStatus(wid, t, s)),
    priority: (t: Task, p: Priority | null) => attempt(savePriority(wid, t, p)),
    due: (t: Task, d: Day | null, shift = false) => attempt(saveDue(wid, t, d, shift)),
    assignee: (t: Task, id: string, name: string) => attempt(toggleAssignee(wid, t, id, name)),
    toggleDone: (t: Task) => {
      const all = statusesOf(t.spaceId);
      const was = statusOf(t);
      const next = isDone(t) ? firstOpen(all) : firstDone(all);
      if (!next) return toast("This space has no completed status. Add one from the space page.", { tone: "error" });
      void attempt(setStatus(wid, t, next));
      if (next.kind === "done") toast(`Completed “${t.title}”`, { action: { label: "Undo", run: () => void attempt(setStatus(wid, { ...t, completedAt: null }, was)) } });
    },
  };
}

/** Creates a task in the current list or space and says so if the filters hide it. */
export function useAddTask(scope: Scope, filters: Filters, day: Day) {
  const { wid, statusesOf } = useWorkspace();
  return (title: string, listId: string, defaults: Partial<NewTask> = {}) => {
    const statuses = statusesOf(scope.spaceId);
    const status = statuses.find((s) => s.id === defaults.statusId) ?? firstOpen(statuses);
    const done = status.kind === "done";
    const input: NewTask = { ...defaults, listId, spaceId: scope.spaceId, title, statusId: status.id, completedAt: done ? Date.now() : null };
    return attempt(createTask(wid, input)).then((id) => {
      const draft = { tags: [], assigneeIds: [], priority: null, dueDate: null, ...input } as unknown as Task;
      if (id && !input.parentId && (!matches(draft, filters, day, done, scope.fields) || (done && !filters.completed))) toast("Task added. Your filters are hiding it.");
      return id;
    });
  };
}
