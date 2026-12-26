import { priorityOf } from "../constants";
import { shiftDay } from "../dates";
import type { Automation, AutomationCondition, Day, Priority, Space, Status, Task, TaskList } from "../types";

/** Pure rules for automations: no reading or writing here, so the browser and the scheduled job behave the same. */
export type TaskEvent =
  | { type: "created" }
  | { type: "status"; from: string; to: string }
  | { type: "assigned" }
  | { type: "priority"; to: Priority | null }
  | { type: "due" };

export const MAX_ACTIONS = 10;
export const MAX_CONDITIONS = 5;
/** For everything one change sets off together. */
export const MAX_PER_EVENT = 20;
export const NONE = "none";

export interface World {
  spaces: Pick<Space, "id" | "statuses">[];
  lists: Pick<TaskList, "id" | "spaceId" | "name">[];
  people: { id: string; name: string }[];
  today: Day;
  taskUrl: string;
}
export type Send = { by: Automation } & (
  | { kind: "comment"; text: string }
  | { kind: "notify"; to: string[]; title: string; body: string }
  | { kind: "post"; channelId: string; text: string }
);
export interface Plan {
  changes: Partial<Pick<Task, "listId" | "spaceId" | "statusId" | "priority" | "assigneeIds" | "tags" | "startDate" | "dueDate">>;
  /** Set when the status changes. */
  status: Status | null;
  history: string[];
  assigned: { userId: string; by: Automation }[];
  sends: Send[];
  problems: { by: Automation; text: string }[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const kindOf = (w: Pick<World, "spaces">, spaceId: string, statusId: string) => w.spaces.find((s) => s.id === spaceId)?.statuses.find((s) => s.id === statusId)?.kind;

function triggered(a: Automation, e: TaskEvent, t: Task, w: Pick<World, "spaces">): boolean {
  const g = a.trigger;
  if (g.type === "status" && e.type === "status") {
    if (e.from === e.to) return false;
    if (g.to) return e.to === g.to;
    return !g.toKind || (kindOf(w, t.spaceId, e.to) === g.toKind && kindOf(w, t.spaceId, e.from) !== g.toKind);
  }
  if (g.type === "priority" && e.type === "priority") return !g.to || g.to === e.to;
  return g.type === e.type;
}
export function holds(c: AutomationCondition, t: Task): boolean {
  const yes = c.field === "priority" ? (t.priority ?? NONE) === c.value
    : c.field === "tag" ? t.tags.some((x) => same(x, c.value))
    : c.field === "assignee" ? (c.value === NONE ? !t.assigneeIds.length : t.assigneeIds.includes(c.value))
    : t.listId === c.value;
  return c.op === "isNot" ? !yes : yes;
}
/** Subtasks are left alone: they follow their parent. */
export const inScope = (a: Automation, t: Pick<Task, "spaceId" | "listId" | "parentId">) =>
  a.enabled && !t.parentId && a.spaceId === t.spaceId && (!a.listId || a.listId === t.listId);

/** The automations that these changes to `t` set off, oldest first. */
export const matching = (all: Automation[], events: TaskEvent[], t: Task, w: Pick<World, "spaces">) =>
  all.filter((a) => inScope(a, t) && events.some((e) => triggered(a, e, t, w)) && a.conditions.every((c) => holds(c, t)))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

export const signature = (a: Pick<Automation, "name">) => `Sent by the automation “${a.name}”.`;

/** Works out what the automations do to `task`, in order. Each one sees what the ones before it changed. */
export function plan(automations: Automation[], task: Task, w: World): Plan {
  const p: Plan = { changes: {}, status: null, history: [], assigned: [], sends: [], problems: [] };
  const now = { ...task };
  let left = MAX_PER_EVENT;
  const set = (patch: Plan["changes"], line: string, by: Automation) => {
    Object.assign(now, patch);
    Object.assign(p.changes, patch);
    p.history.push(`${line} (automation “${by.name}”)`);
  };
  const statusesOf = (id: string) => w.spaces.find((s) => s.id === id)?.statuses ?? [];
  const nameOf = (id: string) => w.people.find((x) => x.id === id)?.name;

  for (const by of automations) {
    const fail = (text: string) => p.problems.push({ by, text });
    for (const a of by.actions) {
      if (left-- <= 0) { fail(`it stopped after ${MAX_PER_EVENT} actions`); return p; }
      switch (a.type) {
        case "setStatus": {
          const s = statusesOf(now.spaceId).find((x) => x.id === a.statusId);
          if (!s) fail("the status it sets no longer exists");
          else if (s.id !== now.statusId) { set({ statusId: s.id }, `moved this to ${s.name}`, by); p.status = s; }
          break;
        }
        case "setPriority":
          if ((a.priority ?? null) !== now.priority) set({ priority: a.priority ?? null }, a.priority ? `changed priority to ${priorityOf(a.priority)?.label ?? a.priority}` : "cleared the priority", by);
          break;
        case "assign": {
          const name = nameOf(a.userId);
          if (!name) fail("the person it assigns is no longer in the workspace");
          else if (!now.assigneeIds.includes(a.userId)) { set({ assigneeIds: [...now.assigneeIds, a.userId] }, `assigned ${name}`, by); p.assigned.push({ userId: a.userId, by }); }
          break;
        }
        case "unassign":
          if (now.assigneeIds.includes(a.userId)) {
            set({ assigneeIds: now.assigneeIds.filter((x) => x !== a.userId) }, `unassigned ${nameOf(a.userId) ?? "a former teammate"}`, by);
            p.assigned = p.assigned.filter((x) => x.userId !== a.userId);
          }
          break;
        case "addTag":
          if (a.tag.trim() && !now.tags.some((x) => same(x, a.tag))) set({ tags: [...now.tags, a.tag.trim()] }, `added the tag ${a.tag.trim()}`, by);
          break;
        case "removeTag":
          if (now.tags.some((x) => same(x, a.tag))) set({ tags: now.tags.filter((x) => !same(x, a.tag)) }, `removed the tag ${a.tag.trim()}`, by);
          break;
        case "setDue": {
          const dueDate = shiftDay(w.today, a.inDays);
          if (dueDate !== now.dueDate) set({ dueDate, startDate: now.startDate && now.startDate > dueDate ? dueDate : now.startDate }, `set the due date to ${dueDate}`, by);
          break;
        }
        case "moveToList": {
          const l = w.lists.find((x) => x.id === a.listId);
          const first = l && statusesOf(l.spaceId)[0];
          if (!l || !first) fail("the list it moves tasks to no longer exists");
          else if (l.id !== now.listId) {
            const away = l.spaceId !== now.spaceId;
            set({ listId: l.id, spaceId: l.spaceId, ...(away ? { statusId: first.id } : {}) }, `moved this to the list ${l.name}`, by);
            if (away) p.status = first;
          }
          break;
        }
        case "comment":
          p.sends.push({ by, kind: "comment", text: `${a.text.trim()}\n\n${signature(by)}` });
          break;
        case "notify": {
          const to = a.target === "creator" ? [now.createdBy] : a.target === "assignees" ? now.assigneeIds : [a.userId ?? ""];
          const known = [...new Set(to)].filter(nameOf);
          if (a.target === "user" && !known.length) fail("the person it notifies is no longer in the workspace");
          if (known.length) p.sends.push({ by, kind: "notify", to: known, title: a.text.trim().replace(/\s+/g, " ").slice(0, 200), body: `On “${now.title.slice(0, 300)}”, from the automation “${by.name}”.` });
          break;
        }
        case "postToChannel":
          p.sends.push({ by, kind: "post", channelId: a.channelId, text: `${a.text.trim()}\n\n[${now.title.replace(/[[\]\n]/g, " ").trim() || "Open the task"}](${w.taskUrl})\n${signature(by)}` });
      }
    }
  }
  return p;
}

/** How late the scheduled job may still run a due-date automation, in days. */
export const CATCH_UP = 2;
/** The due dates an automation acts on today, including days the scheduled job missed. */
export function dueDays(offsetDays: number, today: Day): Day[] {
  return Array.from({ length: CATCH_UP + 1 }, (_, i) => shiftDay(today, -offsetDays - i));
}
/** Two people, or two runs, can never act twice on the same due date. */
export const claimId = (automationId: string, taskId: string, dueDate: Day) => `auto_${automationId}_${taskId}_${dueDate}`;

const isText = (v: unknown) => typeof v === "string";
const ACTION_FIELDS: Record<string, string[]> = {
  setStatus: ["statusId"], setPriority: [], assign: ["userId"], unassign: ["userId"], addTag: ["tag"], removeTag: ["tag"], setDue: [], moveToList: ["listId"],
  comment: ["text"], notify: ["target", "text"], postToChannel: ["channelId", "text"],
};
/** False for a damaged document, so one of those can't stop the page or the other automations. */
export function usable(a: Automation): boolean {
  return isText(a.name) && isText(a.spaceId) && ["created", "status", "assigned", "priority", "due"].includes(a.trigger?.type)
    && (a.trigger.type !== "due" || Number.isInteger(a.trigger.offsetDays))
    && Array.isArray(a.conditions) && a.conditions.every((c) => isText(c?.field) && isText(c.value))
    && Array.isArray(a.actions) && a.actions.length > 0
    && a.actions.every((x) => ACTION_FIELDS[x?.type]?.every((f) => isText((x as unknown as Record<string, unknown>)[f])) && (x.type !== "setDue" || Number.isInteger(x.inDays)));
}
