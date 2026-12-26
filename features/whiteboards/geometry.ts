import type { BoardItem } from "@/lib/types";

export interface Point { x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number }
/** screen = board * k + (x, y) */
export interface View { x: number; y: number; k: number }
export type Ends = [number, number, number, number];
export type ItemType = BoardItem["type"];

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;
export const MIN_SIZE = 24;
const FAR = 1_000_000;
const TYPES: ItemType[] = ["note", "text", "rect", "ellipse", "diamond", "arrow", "pen", "task"];

const num = (v: unknown, or = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-FAR, Math.min(FAR, v)) : or);
const id = (v: unknown) => (typeof v === "string" && v ? v : null);
/** Items come from other people's browsers or the clipboard. Anything that can't be drawn becomes null. */
export function readItem(raw: unknown): BoardItem | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || typeof r.id !== "string" || !TYPES.includes(r.type as ItemType)) return null;
  const points = Array.isArray(r.points) ? r.points.slice(0, 4000).map((p) => num(p)) : [];
  if ((r.type === "arrow" && points.length < 4) || (r.type === "pen" && points.length < 2)) return null;
  return {
    id: r.id, type: r.type as ItemType, x: num(r.x), y: num(r.y), w: Math.max(1, num(r.w, 1)), h: Math.max(1, num(r.h, 1)), z: num(r.z),
    color: typeof r.color === "string" ? r.color : "ink", text: typeof r.text === "string" ? r.text : "", points,
    fromId: id(r.fromId), toId: id(r.toId), taskId: id(r.taskId), createdBy: typeof r.createdBy === "string" ? r.createdBy : "",
  };
}

export const center = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
export const boxOf = (a: Point, b: Point): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
export const overlaps = (a: Box, b: Box) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
export function union(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}
export const round = (n: number) => Math.round(n * 10) / 10;

/** Where a line from the middle of an item towards `to` leaves its outline, plus a small gap. */
function leave(item: BoardItem, to: Point): Point {
  const c = center(item);
  const [dx, dy] = [to.x - c.x, to.y - c.y];
  const far = Math.hypot(dx, dy);
  if (!far) return c;
  const [a, b] = [Math.abs(dx) / (item.w / 2), Math.abs(dy) / (item.h / 2)];
  const t = 1 / (item.type === "ellipse" ? Math.hypot(a, b) : item.type === "diamond" ? a + b : Math.max(a, b)) + 5 / far;
  return t >= 1 ? c : { x: c.x + dx * t, y: c.y + dy * t };
}
/** Ends of an arrow right now. An end tied to an item follows it; if that item is gone, the saved point is used. */
export function endsOf(a: BoardItem, byId: Map<string, BoardItem>): Ends {
  const [x1, y1, x2, y2] = a.points;
  const from = a.fromId ? byId.get(a.fromId) : undefined;
  const to = a.toId ? byId.get(a.toId) : undefined;
  const start = from ? center(from) : { x: x1, y: y1 };
  const end = to ? center(to) : { x: x2, y: y2 };
  const s = from ? leave(from, end) : start;
  const e = to ? leave(to, start) : end;
  return [round(s.x), round(s.y), round(e.x), round(e.y)];
}
export const endsBox = ([x1, y1, x2, y2]: Ends): Box => boxOf({ x: x1, y: y1 }, { x: x2, y: y2 });
export const arrowFields = (points: Ends) => { const b = endsBox(points); return { points: points.map(round), x: round(b.x), y: round(b.y), w: Math.max(1, round(b.w)), h: Math.max(1, round(b.h)) }; };
export const canConnect = (i: BoardItem) => i.type !== "arrow" && i.type !== "pen";

export const toBoard = (v: View, p: Point): Point => ({ x: (p.x - v.x) / v.k, y: (p.y - v.y) / v.k });
export const zoomAt = (v: View, at: Point, k: number): View => {
  const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, k));
  return { k: next, x: at.x - ((at.x - v.x) / v.k) * next, y: at.y - ((at.y - v.y) / v.k) * next };
};
/** Fits a box between the toolbars: on the left on wide screens, at the bottom on phones. */
export function fitView(box: Box | null, size: { w: number; h: number }): View {
  if (!box) return { x: size.w / 2, y: size.h / 2, k: 1 };
  const wide = size.w >= 560;
  const room: Box = { x: wide ? 80 : 24, y: 68, w: size.w - (wide ? 112 : 48), h: size.h - (wide ? 136 : 190) };
  const k = Math.max(MIN_ZOOM, Math.min(1.25, room.w / Math.max(1, box.w), room.h / Math.max(1, box.h)));
  const [c, m] = [center(box), center(room)];
  return { k, x: m.x - c.x * k, y: m.y - c.y * k };
}

/** Drops points that add nothing to a pen stroke (Ramer-Douglas-Peucker, without recursion). */
export function simplify(p: Point[], slack: number): Point[] {
  if (p.length < 3) return p;
  const keep = new Set([0, p.length - 1]);
  const todo: [number, number][] = [[0, p.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!;
    const [dx, dy] = [p[b].x - p[a].x, p[b].y - p[a].y];
    const len = Math.hypot(dx, dy);
    let worst = slack;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = len ? Math.abs(dy * (p[i].x - p[a].x) - dx * (p[i].y - p[a].y)) / len : Math.hypot(p[i].x - p[a].x, p[i].y - p[a].y);
      if (d > worst) { worst = d; at = i; }
    }
    if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep.has(i));
}
export function strokeFields(raw: Point[], zoom: number) {
  let slack = 0.7 / zoom;
  let line = simplify(raw, slack);
  while (line.length > 1500) line = simplify(line, (slack *= 2));
  const box = union(line.map((p) => ({ ...p, w: 0, h: 0 })))!;
  return { x: round(box.x), y: round(box.y), w: Math.max(1, round(box.w)), h: Math.max(1, round(box.h)), points: line.flatMap((p) => [round(p.x - box.x), round(p.y - box.y)]) };
}

export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export function resizeBox(b: Box, handle: Handle, d: Point, keepShape: boolean): Box {
  let { x, y, w, h } = b;
  if (handle.includes("e")) w = Math.max(MIN_SIZE, b.w + d.x);
  if (handle.includes("s")) h = Math.max(MIN_SIZE, b.h + d.y);
  if (handle.includes("w")) w = Math.max(MIN_SIZE, b.w - d.x);
  if (handle.includes("n")) h = Math.max(MIN_SIZE, b.h - d.y);
  if (keepShape && handle.length === 2) {
    const s = Math.max(w / b.w, h / b.h, MIN_SIZE / Math.min(b.w, b.h, MIN_SIZE));
    w = b.w * s;
    h = b.h * s;
  }
  if (handle.includes("w")) x = b.x + b.w - w;
  if (handle.includes("n")) y = b.y + b.h - h;
  return { x, y, w, h };
}
