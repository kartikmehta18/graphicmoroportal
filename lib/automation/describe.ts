import { priorityOf } from "../constants";
import type { Automation, AutomationAction, AutomationCondition, AutomationTrigger, StatusKind } from "../types";
import { MAX_ACTIONS, MAX_CONDITIONS, NONE } from "./engine";

/** Looks things up by id. Null means it is gone, or hidden from this person. */
export interface Names {
  space: (id: string) => string | null;
  list: (id: string) => { name: string; spaceId: string } | null;
  status: (spaceId: string, id: string) => string | null;
  person: (id: string) => string | null;
  channel: (id: string) => { name: string; private: boolean } | null;
}
export type Draft = Omit<Automation, "id" | "createdBy" | "createdAt">;

export const KIND_LABELS: Record<StatusKind, string> = { open: "not started", active: "in progress", done: "finished" };
const quote = (raw: string) => {
  const s = raw.trim().replace(/\s+/g, " ");
  return `“${s.length > 60 ? `${s.slice(0, 57)}…` : s.replace(/\.$/, "")}”`;
};
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const join = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

export function dueWhen(offset: number): string {
  return offset === 0 ? "on the due date" : offset < 0 ? `${days(-offset)} before the due date` : `${days(offset)} after the due date`;
}
function triggerText(t: AutomationTrigger, spaceId: string, n: Names): string {
  switch (t.type) {
    case "created": return "is added";
    case "status": return t.to ? `moves to ${n.status(spaceId, t.to) ?? "a deleted status"}` : t.toKind === "done" ? "is finished" : t.toKind ? `moves to a status that counts as ${KIND_LABELS[t.toKind]}` : "changes status";
    case "assigned": return "gets a new assignee";
    case "priority": return t.to ? `becomes ${priorityOf(t.to)?.label.toLowerCase() ?? t.to} priority` : "changes priority";
    case "due": return "is still open";
  }
}
function conditionText(c: AutomationCondition, n: Names): string {
  const no = c.op === "isNot";
  const is = no ? "is not" : "is";
  switch (c.field) {
    case "priority": return `its priority ${is} ${c.value === NONE ? "empty" : (priorityOf(c.value as never)?.label.toLowerCase() ?? c.value)}`;
    case "tag": return `it ${no ? "does not have" : "has"} the tag ${c.value.trim()}`;
    case "assignee": return c.value === NONE ? (no ? "someone is assigned" : "nobody is assigned") : `it ${is} assigned to ${n.person(c.value) ?? "someone who left"}`;
    case "list": return `it ${is} in ${n.list(c.value)?.name ?? "a deleted list"}`;
  }
}
function actionText(a: AutomationAction, spaceId: string, n: Names): string {
  switch (a.type) {
    case "setStatus": return `move it to ${n.status(spaceId, a.statusId) ?? "a deleted status"}`;
    case "setPriority": return a.priority ? `set its priority to ${priorityOf(a.priority)?.label.toLowerCase() ?? a.priority}` : "clear its priority";
    case "assign": return `assign ${n.person(a.userId) ?? "someone who left"}`;
    case "unassign": return `unassign ${n.person(a.userId) ?? "someone who left"}`;
    case "addTag": return `add the tag ${a.tag.trim()}`;
    case "removeTag": return `remove the tag ${a.tag.trim()}`;
    case "setDue": return a.inDays === 0 ? "make it due the same day" : `make it due ${days(a.inDays)} later`;
    case "moveToList": return `put it in ${n.list(a.listId)?.name ?? "a deleted list"}`;
    case "comment": return `comment ${quote(a.text)}`;
    case "notify": return `tell ${a.target === "creator" ? "whoever created it" : a.target === "assignees" ? "its assignees" : (n.person(a.userId ?? "") ?? "someone who left")} ${quote(a.text)}`;
    case "postToChannel": return `post ${quote(a.text)} in ${n.channel(a.channelId) ? `#${n.channel(a.channelId)!.name}` : "a channel you can’t see"}`;
  }
}
/** The whole automation as one sentence. */
export function describe(a: Draft, n: Names): string {
  const list = a.listId ? (n.list(a.listId)?.name ?? "a deleted list") : null;
  const where = `in ${list ? `${list} (${n.space(a.spaceId) ?? "deleted space"})` : (n.space(a.spaceId) ?? "a deleted space")}`;
  const when = a.trigger.type === "due" ? `${dueWhen(a.trigger.offsetDays).replace(/^./, (c) => c.toUpperCase())}, when a task ${where} is still open` : `When a task ${where} ${triggerText(a.trigger, a.spaceId, n)}`;
  const only = a.conditions.length ? ` and ${join(a.conditions.map((c) => conditionText(c, n)))}` : "";
  return `${when}${only}: ${join(a.actions.map((x) => actionText(x, a.spaceId, n)))}.`;
}

/** Things it refers to that are gone, in words for a warning. */
export function broken(a: Draft, n: Names): string[] {
  const out: string[] = [];
  const person = (id: string | null) => { if (!n.person(id ?? "")) out.push("Someone it mentions is no longer in the workspace."); };
  const status = (id: string) => { if (!n.status(a.spaceId, id)) out.push("A status it uses was deleted."); };
  const list = (id: string) => { if (!n.list(id)) out.push("A list it uses was deleted."); };
  if (!n.space(a.spaceId)) return ["The space it belongs to was deleted, so it never runs."];
  if (a.listId && !n.list(a.listId)) out.push("The list it watches was deleted, so it never runs.");
  if (a.trigger.type === "status" && a.trigger.to) status(a.trigger.to);
  for (const c of a.conditions) {
    if (c.field === "assignee" && c.value !== NONE) person(c.value);
    if (c.field === "list") list(c.value);
  }
  for (const x of a.actions) {
    if (x.type === "setStatus") status(x.statusId);
    if (x.type === "assign" || x.type === "unassign") person(x.userId);
    if (x.type === "moveToList") list(x.listId);
    if (x.type === "notify" && x.target === "user") person(x.userId);
    if (x.type === "postToChannel" && !n.channel(x.channelId)) out.push("The channel it posts to was deleted, or it is private and you are not in it.");
  }
  return [...new Set(out)];
}

export interface Errors { name?: string; place?: string; trigger?: string; conditions: Record<number, string>; actions: Record<number, string>; form?: string }
/** What still has to be filled in before saving. Null when it is ready. */
export function check(a: Draft, n: Names): Errors | null {
  const e: Errors = { conditions: {}, actions: {} };
  if (!a.name.trim()) e.name = "Give it a name, so people can tell where a change came from.";
  if (!n.space(a.spaceId)) e.place = "Choose a space.";
  else if (a.listId && !n.list(a.listId)) e.place = "That list was deleted. Choose another one.";
  if (a.trigger.type === "status" && a.trigger.to && !n.status(a.spaceId, a.trigger.to)) e.trigger = "Choose a status.";
  if (a.trigger.type === "due" && !(Number.isInteger(a.trigger.offsetDays) && Math.abs(a.trigger.offsetDays) <= 365)) e.trigger = "Use a whole number of days, up to 365.";
  a.conditions.forEach((c, i) => {
    const ok = c.field === "tag" ? !!c.value.trim() : c.field === "assignee" ? c.value === NONE || !!n.person(c.value) : c.field === "list" ? !!n.list(c.value) : !!c.value;
    if (!ok) e.conditions[i] = c.field === "tag" ? "Type a tag." : "Choose one that still exists.";
  });
  let left = false;
  a.actions.forEach((x, i) => {
    const bad = (text: string) => { e.actions[i] ??= text; };
    if (x.type === "setStatus") {
      if (!n.status(a.spaceId, x.statusId)) bad("Choose a status.");
      if (left) bad("Put this before the move: the other space has its own statuses.");
    }
    if ((x.type === "assign" || x.type === "unassign") && !n.person(x.userId)) bad("Choose a person.");
    if ((x.type === "addTag" || x.type === "removeTag") && !x.tag.trim()) bad("Type a tag.");
    if (x.type === "setDue" && !(Number.isInteger(x.inDays) && x.inDays >= 0 && x.inDays <= 3650)) bad("Use a whole number of days, 0 or more.");
    if (x.type === "moveToList") {
      const l = n.list(x.listId);
      if (!l) bad("Choose a list.");
      else if (l.spaceId !== a.spaceId) left = true;
    }
    if ((x.type === "comment" || x.type === "notify" || x.type === "postToChannel") && !x.text.trim()) bad("Write what it should say.");
    if (x.type === "notify" && x.target === "user" && !n.person(x.userId ?? "")) bad("Choose a person.");
    if (x.type === "postToChannel" && !n.channel(x.channelId)) bad("Choose a channel.");
  });
  if (!a.actions.length) e.form = "Add at least one thing for it to do.";
  if (a.actions.length > MAX_ACTIONS) e.form = `Use up to ${MAX_ACTIONS} actions.`;
  if (a.conditions.length > MAX_CONDITIONS) e.form = `Use up to ${MAX_CONDITIONS} conditions.`;
  return e.name || e.place || e.trigger || e.form || Object.keys(e.conditions).length || Object.keys(e.actions).length ? e : null;
}
