"use client";
import { useState } from "react";
import { closestCenter, KeyboardSensor, MouseSensor, pointerWithin, TouchSensor, useSensor, useSensors, type Announcements, type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent, type KeyboardCoordinateGetter } from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import type { Task } from "@/lib/types";
import type { Group } from "./model";

/** Arrow keys jump to the nearest drop target in that direction. Targets with data.noKeys are skipped. */
const step: KeyboardCoordinateGetter = (event, { context: { collisionRect: me, droppableRects, droppableContainers } }) => {
  const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.code];
  if (!dir || !me) return;
  event.preventDefault();
  let best: { x: number; y: number } | undefined;
  let low = Infinity;
  for (const c of droppableContainers.getEnabled()) {
    const r = droppableRects.get(c.id);
    if (!r || c.data.current?.noKeys) continue;
    const dx = r.left + r.width / 2 - (me.left + me.width / 2);
    const dy = r.top + r.height / 2 - (me.top + me.height / 2);
    const along = dx * dir[0] + dy * dir[1];
    const across = Math.abs(dir[0] ? dy : dx);
    if (along < 4 || (dir[1] && across > Math.max(me.width, r.width) / 2)) continue;
    const score = along + across * 0.2;
    if (score < low) { low = score; best = { x: me.left + dx, y: me.top + dy }; }
  }
  return best;
};
/** Mouse, long-press on touch, and Space + arrows on the keyboard. Enter stays free for opening. */
export const useDragSensors = () => useSensors(
  useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
  useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  useSensor(KeyboardSensor, { coordinateGetter: step, scrollBehavior: "auto", keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] } }),
);
export const INSTRUCTIONS = { draggable: "Press space to pick up. Use the arrow keys to move, space to drop, and escape to cancel." };
export const announce = (item: (id: string) => string, place: (id: string) => string): Announcements => ({
  onDragStart: ({ active }) => `Picked up ${item(String(active.id))}.`,
  onDragOver: ({ active, over }) => (over ? `${item(String(active.id))} is over ${place(String(over.id))}.` : undefined),
  onDragEnd: ({ active, over }) => (over ? `${item(String(active.id))} was dropped on ${place(String(over.id))}.` : `${item(String(active.id))} went back.`),
  onDragCancel: ({ active }) => `Cancelled. ${item(String(active.id))} went back.`,
});

const collide: CollisionDetection = (args) => {
  const all = args.droppableContainers;
  if (!args.pointerCoordinates) return closestCenter({ ...args, droppableContainers: all.filter((c) => !c.data.current?.noKeys) });
  const groups = all.filter((c) => c.data.current?.isGroup);
  const hit = pointerWithin({ ...args, droppableContainers: groups })[0] ?? closestCenter({ ...args, droppableContainers: groups })[0];
  if (!hit) return [];
  const key = groups.find((c) => c.id === hit.id)!.data.current!.group;
  const cards = all.filter((c) => !c.data.current?.isGroup && c.data.current?.group === key);
  const bottom = Math.max(...cards.map((c) => args.droppableRects.get(c.id)?.bottom ?? 0));
  return cards.length && args.pointerCoordinates.y <= bottom ? closestCenter({ ...args, droppableContainers: cards }) : [hit];
};

type Cols = Record<string, string[]>;
/** A task can sit in two groups (two assignees), so drag ids carry the group they started in. */
const rowId = (group: string, task: string) => `${group}|${task}`;
export const taskIdOf = (id: string) => id.slice(id.indexOf("|") + 1);
export const groupId = (key: string) => `group:${key}`;
export interface Drop { task: Task; from: string; to: string; others: Task[]; index: number }

/** Drag between and within groups. `onDrop` returns false when nothing was saved, so the card goes back. */
export function useGroupDrag(groups: Group[], tasks: Task[], onDrop: (d: Drop) => boolean) {
  const [drag, setDrag] = useState<{ active: string | null; from: string; cols: Cols; seen: Task[] } | null>(null);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const base: Cols = Object.fromEntries(groups.map((g) => [g.key, g.tasks.map((t) => rowId(g.key, t.id))]));
  // After a drop, keep showing the new position until the saved data arrives.
  const live = drag && (drag.active || drag.seen === tasks) ? drag : null;
  const cols = live?.cols ?? base;
  const holder = (c: Cols, id: string) => Object.keys(c).find((k) => c[k].includes(id));

  const onDragStart = ({ active }: DragStartEvent) => {
    const id = String(active.id);
    setDrag({ active: id, from: holder(base, id) ?? "", cols: base, seen: tasks });
  };
  const onDragOver = ({ active, over }: DragOverEvent) => {
    const to = over?.data.current?.group as string | undefined;
    const id = String(active.id);
    if (!over || !to) return;
    const below = !!active.rect.current.translated && active.rect.current.translated.top > over.rect.top + over.rect.height / 2;
    setDrag((d) => {
      const from = d && holder(d.cols, id);
      if (!d || !from || from === to || !d.cols[to]) return d;
      const target = [...d.cols[to]];
      const at = target.indexOf(String(over.id));
      target.splice(at < 0 ? target.length : at + (below ? 1 : 0), 0, id);
      return { ...d, cols: { ...d.cols, [from]: d.cols[from].filter((x) => x !== id), [to]: target } };
    });
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const id = String(active.id);
    const task = byId.get(taskIdOf(id));
    const to = drag && holder(drag.cols, id);
    if (!drag || !task || !over || !to) return setDrag(null);
    let ids = drag.cols[to];
    const was = ids.indexOf(id);
    const target = over.data.current?.isGroup ? ids.length - 1 : ids.indexOf(String(over.id));
    if (target >= 0) ids = arrayMove(ids, was, target);
    if (to === drag.from && ids.every((x, i) => x === base[to][i])) return setDrag(null);
    const others = ids.filter((x) => x !== id).flatMap((x) => byId.get(taskIdOf(x)) ?? []);
    const saved = onDrop({ task, from: drag.from, to, others, index: ids.indexOf(id) });
    setDrag(saved ? { active: null, from: drag.from, cols: { ...drag.cols, [to]: ids }, seen: tasks } : null);
  };
  const title = (id: string) => (id.startsWith("group:") ? (groups.find((g) => groupId(g.key) === id)?.label ?? "group") : (byId.get(taskIdOf(id))?.title ?? "task"));
  return {
    activeId: live?.active ?? null,
    activeTask: live?.active ? byId.get(taskIdOf(live.active)) : undefined,
    itemsOf: (key: string) => (cols[key] ?? []).flatMap((id) => { const task = byId.get(taskIdOf(id)); return task ? [{ id, task }] : []; }),
    context: { collisionDetection: collide, onDragStart, onDragOver, onDragEnd, onDragCancel: () => setDrag(null), accessibility: { announcements: announce(title, title), screenReaderInstructions: INSTRUCTIONS } },
  };
}
