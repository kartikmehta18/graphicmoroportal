import { deleteDoc, doc, getDoc, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { taskChanged } from "../automation/run";
import { shiftDay } from "../dates";
import { db } from "../firebase";
import type { Day, Task, Template, TemplateTask } from "../types";
import { col, me, newRef, now, ref, shortId } from "./core";
import { notify } from "./notifications";
import { activityCol, taskHref } from "./tasks";

export type TemplateInput = Pick<Template, "name" | "description" | "kind" | "tasks">;
export const templatesCol = (wid: string) => col(wid, "templates");
const record = (t: TemplateInput) => ({ name: t.name.trim(), description: t.description.trim(), kind: t.kind, tasks: t.tasks, createdBy: me().uid, createdAt: now() });

export async function createTemplate(wid: string, input: TemplateInput) {
  const r = newRef(wid, "templates");
  await setDoc(r, record(input));
  return r.id;
}
/** Adds a ready-made starter under its own fixed id, unless someone already did. */
export async function addStarter(wid: string, id: string, input: TemplateInput) {
  const r = ref(wid, "templates", id);
  if (!(await getDoc(r)).exists()) await setDoc(r, record(input));
}
export const updateTemplate = (wid: string, id: string, patch: Partial<Pick<Template, "name" | "description">>) => updateDoc(ref(wid, "templates", id), patch);
export const deleteTemplate = (wid: string, id: string) => deleteDoc(ref(wid, "templates", id));

/**
 * Adds the tasks of a template to a list. `start` is day 0 for the due dates; `first` overrides fields of the first task.
 * Returns the ids of the tasks, without the subtasks.
 */
export async function addTemplateTasks(wid: string, place: Pick<Task, "listId" | "spaceId" | "statusId">, tasks: TemplateTask[], start: Day, first: Partial<Task> = {}): Promise<string[]> {
  const uid = me().uid;
  const due = (days: number | null) => (days === null ? null : shiftDay(start, days));
  const stamp = () => ({ createdBy: uid, createdAt: now(), updatedAt: now() });
  const blank = { ...place, description: "", priority: null, assigneeIds: [], tags: [], startDate: null, dueDate: null, estimateMinutes: null, checklist: [], links: [], blockedBy: [], completedAt: null, commentCount: 0 };
  const ids: string[] = [];
  const at = Date.now();
  // In parts, because a big list with subtasks can pass the size of one write. A task and its subtasks stay together.
  for (let i = 0; i < tasks.length; i += 25) {
    const b = writeBatch(db);
    tasks.slice(i, i + 25).forEach((t, n) => {
      const r = newRef(wid, "tasks");
      ids.push(r.id);
      const order = at + (i + n) * 100;
      b.set(r, {
        ...blank, parentId: null, title: t.title, description: t.description, priority: t.priority, tags: t.tags, estimateMinutes: t.estimateMinutes, dueDate: due(t.dueInDays),
        checklist: t.checklist.map((text) => ({ id: shortId(), text, done: false })), ...(i + n ? {} : first), order, ...stamp(),
      });
      b.set(doc(activityCol(wid, r.id)), { actorId: uid, text: "created this from a template", createdAt: now() });

      t.subtasks.forEach((s, k) => b.set(newRef(wid, "tasks"), { ...blank, parentId: r.id, title: s.title, dueDate: due(s.dueInDays), order: order + k, ...stamp() }));
    });
    await b.commit();
  }
  const assigned = first.assigneeIds?.length ? first.assigneeIds : null;
  if (assigned) void notify(wid, { recipientIds: assigned, kind: "assigned", title: `Assigned to you: ${first.title ?? tasks[0].title}`, href: taskHref({ id: ids[0], listId: place.listId }) });
  ids.forEach((id, i) => taskChanged(wid, { id, spaceId: place.spaceId, parentId: null }, [{ type: "created" }, ...(assigned && !i ? [{ type: "assigned" } as const] : [])]));
  return ids;
}
