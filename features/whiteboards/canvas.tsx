"use client";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { newItemId } from "@/lib/data/whiteboards";
import type { BoardItem } from "@/lib/types";
import { arrowFields, boxOf, canConnect, endsBox, endsOf, overlaps, resizeBox, round, strokeFields, toBoard, union, zoomAt, type Box, type Ends, type Handle, type ItemType, type Point, type View } from "./geometry";
import { ItemView } from "./item-view";
import { PALETTE, toneOf, type Theme } from "./palette";
import { outline, strokePath, textHeight, textSize, type Card } from "./shapes";
import type { Board, Changes } from "./use-board";

export type Tool = "select" | "hand" | Exclude<ItemType, "task">;
export const SIZE: Record<Exclude<ItemType, "arrow" | "pen">, { w: number; h: number }> = {
  note: { w: 180, h: 140 }, text: { w: 260, h: 26 }, rect: { w: 180, h: 110 }, ellipse: { w: 180, h: 120 }, diamond: { w: 180, h: 140 }, task: { w: 240, h: 92 },
};

type Gesture =
  | { kind: "pan"; from: Point; view: View; tap: boolean }
  | { kind: "marquee"; from: Point; keep: string[] }
  | { kind: "move"; from: Point; items: BoardItem[]; moved: boolean; tapped: BoardItem; add: boolean }
  | { kind: "resize"; from: Point; handle: Handle; box: Box; items: BoardItem[] }
  | { kind: "end"; which: 0 | 1; arrow: BoardItem }
  | { kind: "draw"; from: Point; type: Exclude<ItemType, "arrow" | "pen" | "task"> }
  | { kind: "arrow"; from: Point; fromId: string | null }
  | { kind: "pen"; points: Point[] };
/** What is being drawn right now, before it becomes an item. */
type Ghost = { kind: "marquee" | "shape"; box: Box; type?: ItemType } | { kind: "arrow"; ends: Ends } | { kind: "pen"; points: Point[] };

const HANDLES: { id: Handle; at: [number, number]; cursor: string }[] = [
  { id: "nw", at: [0, 0], cursor: "nwse-resize" }, { id: "n", at: [0.5, 0], cursor: "ns-resize" }, { id: "ne", at: [1, 0], cursor: "nesw-resize" }, { id: "e", at: [1, 0.5], cursor: "ew-resize" },
  { id: "se", at: [1, 1], cursor: "nwse-resize" }, { id: "s", at: [0.5, 1], cursor: "ns-resize" }, { id: "sw", at: [0, 1], cursor: "nesw-resize" }, { id: "w", at: [0, 0.5], cursor: "ew-resize" },
];
export interface CanvasProps {
  board: Board;
  theme: Theme;
  cards: Map<string, Card>;
  /** Color of the next pen stroke. */
  penColor: string;
  view: View;
  setView: (change: (v: View) => View) => void;
  onSize: (s: { w: number; h: number }) => void;
  tool: Tool;
  panning: boolean;
  selected: string[];
  select: (ids: string[]) => void;
  editing: string | null;
  edit: (id: string) => void;
  /** Adds an item of that type and returns to the select tool. */
  place: (item: Omit<BoardItem, "id" | "z" | "createdBy" | "color">, id: string) => void;
  openTask: (taskId: string) => void;
  children?: ReactNode;
}

export function Canvas({ board, theme, cards, penColor, view, setView, onSize, tool, panning, selected, select, editing, edit, place, openTask, children }: CanvasProps) {
  const box = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const fingers = useRef(new Map<number, Point>());
  const pinch = useRef<{ far: number; mid: Point } | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  const { items, byId, saved } = board;
  const mode = panning ? "hand" : tool;

  const reportSize = useEffectEvent(onSize);
  const onWheel = useEffectEvent((e: WheelEvent) => {
    e.preventDefault();
    const at = local(e);
    const unit = e.deltaMode === 1 ? 16 : 1;
    if (e.ctrlKey || e.metaKey) setView((v) => zoomAt(v, at, v.k * Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) / 180)));
    else setView((v) => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX) * unit, y: v.y - (e.shiftKey ? 0 : e.deltaY) * unit }));
  });
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => onWheel(e);
    el.addEventListener("wheel", wheel, { passive: false });
    const ro = new ResizeObserver(([entry]) => { if (entry.contentRect.width) reportSize({ w: entry.contentRect.width, h: entry.contentRect.height }); });
    ro.observe(el);
    return () => { el.removeEventListener("wheel", wheel); ro.disconnect(); };
  }, []);

  function local(e: { clientX: number; clientY: number }): Point {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  const at = (e: { clientX: number; clientY: number }) => toBoard(view, local(e));
  const under = (p: Point, not?: string | null) => items.findLast((i) => i.id !== not && canConnect(i) && p.x >= i.x && p.x <= i.x + i.w && p.y >= i.y && p.y <= i.y + i.h) ?? null;
  const boxOfItem = (i: BoardItem): Box => (i.type === "arrow" ? endsBox(endsOf(i, byId)) : i);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("textarea")) return;
    const p = at(e);
    if (e.pointerType === "touch") {
      fingers.current.set(e.pointerId, local(e));
      if (fingers.current.size === 2) {
        // A second finger always means moving the board, whatever the first one started.
        stop();
        const [a, b] = [...fingers.current.values()];
        pinch.current = { far: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
        return;
      }
    }
    if (e.button > 1 || gesture.current) return;
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.button === 1) e.preventDefault();
    board.settle();
    const g = begin(e, p);
    gesture.current = g;
    if (g?.kind === "pan") setGrabbing(true);
  };
  const begin = (e: PointerEvent, p: Point): Gesture | null => {
    const pan = (tap: boolean): Gesture => ({ kind: "pan", from: { x: e.clientX, y: e.clientY }, view, tap });
    if (e.button === 1 || mode === "hand") return pan(false);
    if (mode === "pen") return { kind: "pen", points: [p] };
    if (mode === "arrow") { const from = under(p); setTarget(from?.id ?? null); return { kind: "arrow", from: p, fromId: from?.id ?? null }; }
    if (mode !== "select") return { kind: "draw", from: p, type: mode };
    const el = e.target as Element;
    const handle = el.closest<SVGElement>("[data-handle]")?.dataset.handle;
    const chosen = selected.flatMap((id) => byId.get(id) ?? []);
    if (handle === "0" || handle === "1") return chosen[0] ? { kind: "end", which: handle === "0" ? 0 : 1, arrow: chosen[0] } : null;
    if (handle) { const b = union(chosen.map(boxOfItem)); return b && { kind: "resize", from: p, handle: handle as Handle, box: b, items: chosen }; }
    const hit = byId.get(el.closest<SVGElement>("[data-id]")?.dataset.id ?? "");
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!hit) {
      if (e.pointerType === "touch") return pan(true);
      if (!add) select([]);
      return { kind: "marquee", from: p, keep: add ? selected : [] };
    }
    const ids = selected.includes(hit.id) ? selected : add ? [...selected, hit.id] : [hit.id];
    const already = selected.includes(hit.id);
    if (!already) select(ids);
    return { kind: "move", from: p, items: ids.flatMap((id) => byId.get(id) ?? []), moved: false, tapped: hit, add: add && already };
  };

  const move = (e: PointerEvent) => {
    if (fingers.current.has(e.pointerId)) {
      fingers.current.set(e.pointerId, local(e));
      if (pinch.current && fingers.current.size === 2) {
        const [a, b] = [...fingers.current.values()];
        const now = { far: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
        const was = pinch.current;
        pinch.current = now;
        setView((v) => { const z = zoomAt(v, was.mid, v.k * (now.far / Math.max(1, was.far))); return { ...z, x: z.x + now.mid.x - was.mid.x, y: z.y + now.mid.y - was.mid.y }; });
        return;
      }
    }
    const g = gesture.current;
    const p = at(e);
    if (!g) { if (mode === "arrow" && e.pointerType !== "touch") setTarget(under(p)?.id ?? null); return; }
    if (g.kind === "pan") {
      const [dx, dy] = [e.clientX - g.from.x, e.clientY - g.from.y];
      if (Math.hypot(dx, dy) > 5) g.tap = false;
      return setView(() => ({ ...g.view, x: g.view.x + dx, y: g.view.y + dy }));
    }
    if (g.kind === "marquee") {
      const area = boxOf(g.from, p);
      setGhost({ kind: "marquee", box: area });
      return select([...new Set([...g.keep, ...items.filter((i) => overlaps(area, boxOfItem(i))).map((i) => i.id)])]);
    }
    if (g.kind === "pen") {
      const more = e.nativeEvent.getCoalescedEvents?.() ?? [];
      g.points.push(...(more.length ? more.map(at) : [p]));
      return setGhost({ kind: "pen", points: [...g.points] });
    }
    if (g.kind === "draw") return setGhost({ kind: "shape", type: g.type, box: boxOf(g.from, p) });
    if (g.kind === "arrow") {
      setTarget(under(p, g.fromId)?.id ?? g.fromId);
      return setGhost({ kind: "arrow", ends: endsOf(draftArrow(g.from, g.fromId, p), byId) });
    }
    if (g.kind === "end") {
      const free = g.which === 0 ? "fromId" : "toId";
      const other = g.which === 0 ? g.arrow.toId : g.arrow.fromId;
      const hit = under(p, other);
      setTarget(hit?.id ?? null);
      const ends = endsOf(g.arrow, saved);
      if (g.which === 0) [ends[0], ends[1]] = [p.x, p.y];
      else [ends[2], ends[3]] = [p.x, p.y];
      return board.preview({ [g.arrow.id]: { ...arrowFields(ends), [free]: hit?.id ?? null } });
    }
    let [dx, dy] = [p.x - g.from.x, p.y - g.from.y];
    if (g.kind === "move") {
      if (!g.moved && Math.hypot(dx, dy) * view.k < 4) return;
      g.moved = true;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      return board.preview(shifted(g.items, dx, dy));
    }
    board.preview(resized(g, { x: dx, y: dy }, e.shiftKey));
  };

  const up = (e: PointerEvent) => {
    fingers.current.delete(e.pointerId);
    if (pinch.current) { if (!fingers.current.size) pinch.current = null; return; }
    const g = gesture.current;
    if (!g) return;
    const p = at(e);
    gesture.current = null;
    setGhost(null);
    setTarget(null);
    setGrabbing(false);
    if (g.kind === "pan" && g.tap) select([]);
    if (g.kind === "move" && !g.moved) {
      // A plain click on one of several selected items picks just that one.
      if (g.add) select(selected.filter((id) => id !== g.tapped.id));
      else if (!e.shiftKey && !e.ctrlKey && !e.metaKey) { select([g.tapped.id]); if (g.tapped.type === "task" && g.tapped.taskId && e.button === 0) openTask(g.tapped.taskId); }
    }
    if (g.kind === "move" || g.kind === "resize" || g.kind === "end") return board.settle();
    const blank = { text: "", points: [] as number[], fromId: null, toId: null, taskId: null };
    if (g.kind === "pen") place({ ...blank, type: "pen", ...strokeFields(g.points, view.k) }, newItemId(board.wid, board.id));
    if (g.kind === "arrow") {
      const a = draftArrow(g.from, g.fromId, p);
      const ends = endsOf(a, byId);
      if (Math.hypot(ends[2] - ends[0], ends[3] - ends[1]) * view.k > 12) place({ ...blank, type: "arrow", ...arrowFields(ends), fromId: a.fromId, toId: a.toId }, newItemId(board.wid, board.id));
    }
    if (g.kind === "draw") {
      const drawn = boxOf(g.from, p);
      const size = SIZE[g.type];
      const small = Math.max(drawn.w, drawn.h) * view.k < 12;
      const b = small ? { x: g.from.x - (g.type === "text" ? 0 : size.w / 2), y: g.from.y - size.h / 2, ...size } : { x: drawn.x, y: drawn.y, w: Math.max(40, drawn.w), h: g.type === "text" ? size.h : Math.max(32, drawn.h) };
      place({ ...blank, type: g.type, x: round(b.x), y: round(b.y), w: round(b.w), h: round(b.h), points: g.type === "text" ? [20] : [] }, newItemId(board.wid, board.id));
    }
  };
  const stop = () => {
    gesture.current = null;
    setGhost(null);
    setTarget(null);
    setGrabbing(false);
    board.cancel();
  };
  const draftArrow = (from: Point, fromId: string | null, to: Point): BoardItem =>
    ({ id: "", type: "arrow", x: 0, y: 0, w: 1, h: 1, z: 0, color: "ink", text: "", points: [from.x, from.y, to.x, to.y], fromId, toId: under(to, fromId)?.id ?? null, taskId: null, createdBy: "" });

  const layerOf = useMemo(() => items.map((i) => (
    <ItemView key={i.id} item={i} theme={theme} hideText={editing === i.id} ends={i.type === "arrow" ? endsOf(i, byId) : undefined} card={i.taskId ? cards.get(i.taskId) : undefined} />
  )), [items, byId, theme, editing, cards]);

  const chosen = selected.flatMap((id) => byId.get(id) ?? []);
  const frame = union(chosen.map(boxOfItem));
  const onlyArrow = chosen.length === 1 && chosen[0].type === "arrow" ? endsOf(chosen[0], byId) : null;
  const sx = (x: number) => x * view.k + view.x;
  const sy = (y: number) => y * view.k + view.y;
  const lit = target ? byId.get(target) : undefined;
  const cursor = grabbing ? "cursor-grabbing" : mode === "hand" ? "cursor-grab" : mode === "select" ? "cursor-default" : "cursor-crosshair";
  const step = 24 * view.k * (view.k < 0.4 ? 4 : 1);
  return (
    <div ref={box} data-canvas tabIndex={0} role="group" aria-label="Board canvas. Press ? for keyboard shortcuts, or open the item list to read and edit the board as text."
      className={cn("absolute inset-0 touch-none overflow-hidden outline-none select-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset", cursor)}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => { fingers.current.delete(e.pointerId); pinch.current = null; stop(); }}
      onDoubleClick={(e) => {
        // The pointer is captured, so the event's own target is always this element.
        const hit = byId.get(document.elementFromPoint(e.clientX, e.clientY)?.closest<SVGElement>("[data-id]")?.dataset.id ?? "");
        if (hit && hit.type !== "task" && hit.type !== "pen" && mode === "select") edit(hit.id);
      }}>
      <svg className="absolute inset-0 size-full" aria-hidden>
        <defs><pattern id="board-dots" width={step} height={step} x={view.x} y={view.y} patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="var(--line-strong)" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#board-dots)" />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {layerOf}
          {ghost?.kind === "shape" && <path d={outline(ghost.type!, ghost.box.w, ghost.box.h)} transform={`translate(${ghost.box.x} ${ghost.box.y})`} fill="none" stroke="var(--ink-3)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
          {ghost?.kind === "arrow" && <path d={`M${ghost.ends[0]} ${ghost.ends[1]}L${ghost.ends[2]} ${ghost.ends[3]}`} stroke="var(--ink-3)" strokeWidth={2} />}
          {ghost?.kind === "pen" && <path d={strokePath(ghost.points.flatMap((p) => [p.x, p.y]))} fill="none" stroke={toneOf(PALETTE[theme], penColor).line} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />}
        </g>
        {lit && <rect x={sx(lit.x) - 3} y={sy(lit.y) - 3} width={lit.w * view.k + 6} height={lit.h * view.k + 6} rx={6} fill="none" stroke="var(--sun)" strokeWidth={3} />}
        {chosen.length > 1 && chosen.length <= 60 && chosen.map((i) => { const b = boxOfItem(i); return <rect key={i.id} x={sx(b.x)} y={sy(b.y)} width={b.w * view.k} height={b.h * view.k} fill="none" stroke="var(--ink-3)" strokeWidth={1} />; })}
        {frame && !onlyArrow && !editing && (
          <g>
            <rect data-frame x={sx(frame.x) - 4} y={sy(frame.y) - 4} width={frame.w * view.k + 8} height={frame.h * view.k + 8} fill="none" stroke="var(--ink)" strokeWidth={1.5} />
            {mode === "select" && HANDLES.filter((h) => h.id.length === 2 || (chosen.length === 1 && (chosen[0].type !== "text" || h.id === "e" || h.id === "w"))).map(({ id, at: [ax, ay], cursor: c }) => {
              const [x, y] = [sx(frame.x) - 4 + ax * (frame.w * view.k + 8), sy(frame.y) - 4 + ay * (frame.h * view.k + 8)];
              return <g key={id} data-handle={id} style={{ cursor: c }}><rect x={x - 11} y={y - 11} width={22} height={22} fill="transparent" /><rect x={x - 4.5} y={y - 4.5} width={9} height={9} rx={2} fill="var(--surface)" stroke="var(--ink)" strokeWidth={1.5} /></g>;
            })}
          </g>
        )}
        {onlyArrow && !editing && ([0, 1] as const).map((n) => <g key={n} data-handle={n} style={{ cursor: "move" }}><circle cx={sx(onlyArrow[n * 2])} cy={sy(onlyArrow[n * 2 + 1])} r={14} fill="transparent" /><circle cx={sx(onlyArrow[n * 2])} cy={sy(onlyArrow[n * 2 + 1])} r={6} fill="var(--surface)" stroke="var(--ink)" strokeWidth={1.5} /></g>)}
        {ghost?.kind === "marquee" && <rect x={sx(ghost.box.x)} y={sy(ghost.box.y)} width={ghost.box.w * view.k} height={ghost.box.h * view.k} fill="var(--ink)" fillOpacity={0.06} stroke="var(--ink-3)" strokeWidth={1} />}
      </svg>
      {children}
    </div>
  );
}

/** New positions for items moved together. A tied arrow follows its items, so only its loose ends move. */
export function shifted(items: BoardItem[], dx: number, dy: number): Changes {
  return Object.fromEntries(items.flatMap((i) => {
    if (i.type === "arrow") {
      if (i.fromId && i.toId) return [];
      const [x1, y1, x2, y2] = i.points;
      return [[i.id, arrowFields([x1 + dx, y1 + dy, x2 + dx, y2 + dy])]];
    }
    return [[i.id, { x: round(i.x + dx), y: round(i.y + dy) }]];
  }));
}
function resized(g: Extract<Gesture, { kind: "resize" }>, by: Point, shift: boolean): Changes {
  const solo = g.items.length === 1 ? g.items[0] : null;
  const next = resizeBox(g.box, g.handle, by, shift || !solo || solo.type === "pen" || solo.type === "text");
  const [fx, fy] = [next.w / Math.max(1, g.box.w), next.h / Math.max(1, g.box.h)];
  const mapX = (x: number) => next.x + (x - g.box.x) * fx;
  const mapY = (y: number) => next.y + (y - g.box.y) * fy;
  return Object.fromEntries(g.items.map((i) => {
    if (i.type === "arrow") { const [x1, y1, x2, y2] = i.points; return [i.id, arrowFields([mapX(x1), mapY(y1), mapX(x2), mapY(y2)])]; }
    const b = { x: round(mapX(i.x)), y: round(mapY(i.y)), w: Math.max(1, round(i.w * fx)), h: Math.max(1, round(i.h * fy)) };
    if (i.type === "pen") return [i.id, { ...b, points: i.points.map((v, n) => round(v * (n % 2 ? fy : fx))) }];
    if (i.type === "text") {
      // Corners change the size of the letters, sides only where the lines wrap.
      const size = g.handle.length === 2 ? Math.max(8, Math.min(200, round(textSize(i) * fx))) : textSize(i);
      const sized = { ...i, ...b, points: [size] };
      return [i.id, { ...b, points: [size], h: textHeight(sized, i.text) }];
    }
    return [i.id, b];
  }));
}
