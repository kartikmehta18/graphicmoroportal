import { Activity, ClipboardCheck, Clock, FileText, Hash, Layers, ListTodo, Megaphone, Target, Users, type LucideIcon } from "lucide-react";
import { shortId } from "@/lib/data/core";
import { MAX_WIDGETS } from "@/lib/data/dashboards";
import { shiftDay, toDay } from "@/lib/dates";
import type { Day, Task, Widget, WidgetType } from "@/lib/types";
import type { WorkspaceState } from "@/lib/workspace-context";

export type Config = Widget["config"];
export const COLS = 12;
export const MAX_ROWS = 12;
/** Stored in `person` when a widget follows whoever is looking at it. */
export const VIEWER = "me";
export const NOBODY = "none";

export interface WidgetMeta {
  label: string;
  about: string;
  icon: LucideIcon;
  w: number;
  h: number;
  minW: number;
  minH: number;
  config: Config;
}
const TASKS: Config = { spaceId: "", listId: "", person: "", priority: "", tag: "", show: "open", days: 7 };
export const WIDGETS: Record<WidgetType, WidgetMeta> = {
  number: { label: "Number", about: "Counts the tasks that match a filter.", icon: Hash, w: 3, h: 2, minW: 2, minH: 2, config: TASKS },
  tasks: { label: "Task list", about: "Tasks that match a filter, ready to open.", icon: ListTodo, w: 6, h: 4, minW: 3, minH: 3, config: { ...TASKS, sort: "due" } },
  status: { label: "Tasks by status", about: "How much work sits in each status.", icon: Layers, w: 6, h: 4, minW: 3, minH: 3, config: { spaceId: "", person: "", done: false } },
  workload: { label: "Workload per person", about: "Open tasks and estimated hours for everyone.", icon: Users, w: 6, h: 4, minW: 4, minH: 3, config: { spaceId: "" } },
  completed: { label: "Finished over time", about: "Tasks finished per day or week.", icon: Activity, w: 6, h: 4, minW: 4, minH: 4, config: { spaceId: "", person: "", days: 30 } },
  goals: { label: "Goals", about: "Progress on the goals you pick.", icon: Target, w: 6, h: 4, minW: 3, minH: 2, config: { goalIds: [] } },
  updates: { label: "Daily updates", about: "What people wrote most recently.", icon: ClipboardCheck, w: 6, h: 5, minW: 3, minH: 3, config: { person: "", limit: 5 } },
  posts: { label: "Upcoming posts", about: "What goes out next from the planner.", icon: Megaphone, w: 6, h: 4, minW: 3, minH: 3, config: { person: "", days: 14 } },
  time: { label: "Time tracked", about: "Logged hours by person, space or task.", icon: Clock, w: 6, h: 4, minW: 3, minH: 3, config: { spaceId: "", person: "", days: 7, by: "person" } },
  note: { label: "Note", about: "Text, links and checklists you write yourself.", icon: FileText, w: 4, h: 3, minW: 2, minH: 2, config: { text: "" } },
};
export const TYPES = Object.keys(WIDGETS) as WidgetType[];

const clamp = (n: unknown, min: number, max: number, or: number) => (typeof n === "number" && Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : or);
export const fitSize = (type: WidgetType, w: unknown, h: unknown) => {
  const m = WIDGETS[type];
  return { w: clamp(w, m.minW, COLS, m.w), h: clamp(h, m.minH, MAX_ROWS, m.h) };
};
/** Stored widgets come from other people's browsers, so anything unusable is dropped or replaced here. */
export function readWidgets(raw: unknown): Widget[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((x) => {
    if (!x || typeof x !== "object" || typeof x.id !== "string" || seen.has(x.id) || !Object.hasOwn(WIDGETS, x.type)) return [];
    seen.add(x.id);
    const type = x.type as WidgetType;
    return [{ id: x.id, type, title: typeof x.title === "string" ? x.title : WIDGETS[type].label, ...fitSize(type, x.w, x.h), config: { ...WIDGETS[type].config, ...(x.config && typeof x.config === "object" ? x.config : {}) } }];
  });
}
export const str = (c: Config, key: string) => (typeof c[key] === "string" ? (c[key] as string) : "");
export const num = (c: Config, key: string, or: number) => (typeof c[key] === "number" ? (c[key] as number) : or);
export const ids = (c: Config, key: string) => (Array.isArray(c[key]) ? (c[key] as string[]).filter((x) => typeof x === "string") : []);

export function makeWidget(type: WidgetType, more: Partial<Omit<Widget, "id" | "type">> = {}): Widget {
  const m = WIDGETS[type];
  return { id: shortId(), type, title: more.title ?? m.label, w: more.w ?? m.w, h: more.h ?? m.h, config: { ...m.config, ...more.config } };
}

/* Changes to the list of widgets. Each finds its widget by id, so it can be replayed on a newer list. */
export type Change = (list: Widget[]) => Widget[];
export const patchWidget = (id: string, patch: Partial<Omit<Widget, "id" | "type">>): Change => (list) => list.map((w) => (w.id === id ? { ...w, ...patch } : w));
export const patchConfig = (id: string, patch: Config): Change => (list) => list.map((w) => (w.id === id ? { ...w, config: { ...w.config, ...patch } } : w));
export const removeWidget = (id: string): Change => (list) => list.filter((w) => w.id !== id);
export const insertWidget = (widget: Widget, afterId?: string | null): Change => (list) => {
  if (list.some((w) => w.id === widget.id) || list.length >= MAX_WIDGETS) return list;
  const at = afterId === null ? 0 : list.findIndex((w) => w.id === afterId) + 1;
  return at || afterId === null ? [...list.slice(0, at), widget, ...list.slice(at)] : [...list, widget];
};
/** Puts a widget right after another one; null puts it first. */
export const moveWidget = (id: string, afterId: string | null): Change => (list) => {
  const w = list.find((x) => x.id === id);
  const rest = list.filter((x) => x.id !== id);
  const at = afterId === null ? 0 : rest.findIndex((x) => x.id === afterId) + 1;
  return !w || (!at && afterId !== null) ? list : [...rest.slice(0, at), w, ...rest.slice(at)];
};

/* ---------- Task filter ---------- */
export type Show = "open" | "overdue" | "today" | "soon" | "nodate" | "done" | "all";
export const SHOWS: { id: Show; label: string }[] = [
  { id: "open", label: "Open tasks" }, { id: "overdue", label: "Overdue" }, { id: "today", label: "Due today" }, { id: "soon", label: "Due in the next days" },
  { id: "nodate", label: "Open without a due date" }, { id: "done", label: "Finished in the last days" }, { id: "all", label: "All tasks" },
];
/** Filters that count days forward or back. */
export const usesDays = (show: string) => show === "soon" || show === "done";
const personMatches = (t: Task, person: string, uid: string) => !person || (person === NOBODY ? !t.assigneeIds.length : t.assigneeIds.includes(person === VIEWER ? uid : person));

export function filterTasks(tasks: Task[], c: Config, day: Day, uid: string, isDone: WorkspaceState["isDone"]) {
  const [spaceId, listId, person, priority, tag, show] = ["spaceId", "listId", "person", "priority", "tag", "show"].map((k) => str(c, k));
  const days = num(c, "days", 7);
  return tasks.filter((t) => {
    if ((listId ? t.listId !== listId : spaceId && t.spaceId !== spaceId) || !personMatches(t, person, uid)) return false;
    if ((priority && (t.priority ?? NOBODY) !== priority) || (tag && !t.tags.includes(tag))) return false;
    if (!show || show === "all") return true;
    const done = isDone(t);
    if (show === "done") return done && !!t.completedAt && toDay(t.completedAt) > shiftDay(day, -days);
    if (done) return false;
    if (show === "overdue") return !!t.dueDate && t.dueDate < day;
    if (show === "today") return t.dueDate === day;
    if (show === "soon") return !!t.dueDate && t.dueDate >= day && t.dueDate < shiftDay(day, days);
    return show !== "nodate" || !t.dueDate;
  });
}
const RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
export function sortTasks(tasks: Task[], sort: string) {
  const due = (a: Task, b: Task) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
  return [...tasks].sort((a, b) => (sort === "priority" ? (RANK[a.priority ?? ""] ?? 9) - (RANK[b.priority ?? ""] ?? 9) || due(a, b) : sort === "updated" ? b.updatedAt - a.updatedAt : due(a, b) || b.updatedAt - a.updatedAt));
}

/** Names what a widget points at but can no longer find, or null when everything is there. */
export function missingPart(c: Config, ws: Pick<WorkspaceState, "spaces" | "lists" | "members">): string | null {
  if (str(c, "listId") && !ws.lists.some((l) => l.id === c.listId)) return "The list this used was deleted.";
  if (str(c, "spaceId") && !ws.spaces.some((s) => s.id === c.spaceId)) return "The space this used was deleted.";
  const person = str(c, "person");
  return person && person !== VIEWER && person !== NOBODY && !ws.members.some((m) => m.id === person) ? "The person this followed has left the workspace." : null;
}

/* ---------- Starting layouts ---------- */
export interface Layout { id: string; label: string; about: string; build: (spaceId: string) => Widget[] }
export const LAYOUTS: Layout[] = [
  { id: "team", label: "Team overview", about: "Open and late work, who has what, and today’s updates.", build: (spaceId) => [
    makeWidget("number", { title: "Open tasks", config: { spaceId } }),
    makeWidget("number", { title: "Overdue", config: { spaceId, show: "overdue" } }),
    makeWidget("number", { title: "Without an owner", config: { spaceId, person: NOBODY } }),
    makeWidget("number", { title: "Finished in 7 days", config: { spaceId, show: "done" } }),
    makeWidget("workload", { config: { spaceId } }),
    makeWidget("completed", { config: { spaceId } }),
    makeWidget("tasks", { title: "Late tasks", h: 5, config: { spaceId, show: "overdue" } }),
    makeWidget("updates"),
  ] },
  { id: "mine", label: "My work", about: "Follows whoever opens it: their tasks, time and goals.", build: (spaceId) => [
    makeWidget("number", { title: "My open tasks", w: 4, config: { spaceId, person: VIEWER } }),
    makeWidget("number", { title: "Due in 7 days", w: 4, config: { spaceId, person: VIEWER, show: "soon" } }),
    makeWidget("number", { title: "Overdue", w: 4, config: { spaceId, person: VIEWER, show: "overdue" } }),
    makeWidget("tasks", { title: "Next up", w: 7, h: 5, config: { spaceId, person: VIEWER } }),
    makeWidget("time", { title: "My time by task", w: 5, h: 5, config: { spaceId, person: VIEWER, by: "task" } }),
    makeWidget("goals", { w: 12, h: 3 }),
  ] },
  { id: "project", label: "Project status", about: "Statuses, progress and notes for one project.", build: (spaceId) => [
    makeWidget("status", { config: { spaceId } }),
    makeWidget("completed", { config: { spaceId } }),
    makeWidget("tasks", { title: "Due in 14 days", h: 5, config: { spaceId, show: "soon", days: 14 } }),
    makeWidget("time", { title: "Time by person", h: 5, config: { spaceId, days: 30 } }),
    makeWidget("note", { title: "Project notes", w: 12, config: { text: "Write the goal, the deadline and useful links here." } }),
  ] },
  { id: "content", label: "Content plan", about: "Upcoming posts next to the tasks behind them.", build: (spaceId) => [
    makeWidget("posts", { h: 5 }),
    makeWidget("tasks", { h: 5, config: { spaceId } }),
    makeWidget("status", { config: { spaceId } }),
    makeWidget("note", { w: 6, h: 4, title: "Ideas and reminders", config: { text: "- [ ] Add an idea" } }),
  ] },
];
