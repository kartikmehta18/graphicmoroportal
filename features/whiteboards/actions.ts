import { newItemId } from "@/lib/data/whiteboards";
import type { BoardItem } from "@/lib/types";
import { arrowFields, endsOf, readItem, type Ends } from "./geometry";
import type { Changes } from "./use-board";

export const CLIP = "application/x-gm-board";
export const MAX_PASTE = 1000;

/** Copies with new ids. Arrows stay tied to items that were copied along and end in mid-air otherwise. */
export function copies(items: BoardItem[], byId: Map<string, BoardItem>, by: { x: number; y: number }, top: number, wid: string, bid: string): { changes: Changes; ids: string[] } {
  const ids = new Map(items.map((i) => [i.id, newItemId(wid, bid)]));
  const changes: Changes = {};
  items.forEach((i, n) => {
    const next: Partial<BoardItem> = { ...i, z: top + n + 1 };
    delete next.id;
    if (i.type === "arrow") {
      const [x1, y1, x2, y2] = endsOf(i, byId);
      Object.assign(next, arrowFields([x1 + by.x, y1 + by.y, x2 + by.x, y2 + by.y] as Ends), { fromId: ids.get(i.fromId ?? "") ?? null, toId: ids.get(i.toId ?? "") ?? null });
    } else Object.assign(next, { x: i.x + by.x, y: i.y + by.y });
    changes[ids.get(i.id)!] = next;
  });
  return { changes, ids: [...ids.values()] };
}
export const toClipboard = (items: BoardItem[], byId: Map<string, BoardItem>) =>
  JSON.stringify(items.map((i) => (i.type === "arrow" ? { ...i, points: endsOf(i, byId) } : i)));
export function fromClipboard(json: string): BoardItem[] {
  try {
    const raw: unknown = JSON.parse(json);
    return Array.isArray(raw) ? raw.slice(0, MAX_PASTE).flatMap((r) => readItem(r) ?? []) : [];
  } catch { return []; }
}
/** Deleting an item also deletes the arrows tied to it. */
export const withArrows = (ids: string[], items: BoardItem[]) =>
  [...new Set([...ids, ...items.filter((i) => i.type === "arrow" && ((i.fromId && ids.includes(i.fromId)) || (i.toId && ids.includes(i.toId)))).map((i) => i.id)])];

const NAMES: Record<BoardItem["type"], string> = { note: "Note", text: "Text", rect: "Rectangle", ellipse: "Ellipse", diamond: "Diamond", arrow: "Arrow", pen: "Drawing", task: "Task" };
/** How the item list, dialogs and announcements call an item. */
export function nameOf(i: BoardItem, byId: Map<string, BoardItem>, taskTitle: (id: string) => string | undefined): string {
  const short = (s: string) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > 80 ? `${t.slice(0, 80)}…` : t; };
  if (i.type === "task") return `Task: ${short(taskTitle(i.taskId ?? "") ?? "deleted")}`;
  if (i.type === "arrow") {
    const end = (id: string | null) => { const o = id ? byId.get(id) : undefined; return o ? nameOf(o, new Map(), taskTitle) : "a free end"; };
    return `Arrow from ${end(i.fromId)} to ${end(i.toId)}${i.text.trim() ? `, labeled ${short(i.text)}` : ""}`;
  }
  return i.text.trim() ? `${NAMES[i.type]}: ${short(i.text)}` : i.type === "pen" ? "Drawing" : `Empty ${NAMES[i.type].toLowerCase()}`;
}
