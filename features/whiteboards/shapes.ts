import type { BoardItem, StatusKind } from "@/lib/types";
import type { Box, Ends } from "./geometry";
import { toneOf, type Palette } from "./palette";

/** What a linked task shows on its card. */
export interface Card { title: string; status: string; color: string; kind: StatusKind; meta: string; late: boolean; gone: boolean }
/** The screen, the SVG file and the PNG are all drawn from these two marks. */
export type Mark =
  | { d: string; fill?: string; stroke?: string; width?: number }
  | { text: string; x: number; y: number; size: number; weight: number; fill: string; anchor: "start" | "middle" };

export const PAD = 12;
const LINE = 1.3;

let pen: CanvasRenderingContext2D | null = null;
let family = "";
export function fontFamily() {
  family ||= getComputedStyle(document.body).fontFamily || "sans-serif";
  return family;
}
const widths = new Map<string, number>();
function widthOf(text: string, size: number, weight: number) {
  const key = `${weight}|${text}`;
  let at100 = widths.get(key);
  if (at100 === undefined) {
    pen ??= document.createElement("canvas").getContext("2d")!;
    pen.font = `${weight} 100px ${fontFamily()}`;
    at100 = pen.measureText(text).width;
    if (widths.size > 20_000) widths.clear();
    widths.set(key, at100);
  }
  return (at100 * size) / 100;
}
const wrapped = new Map<string, string[]>();
export function wrap(text: string, width: number, size: number, weight = 400): string[] {
  const key = `${size}|${weight}|${Math.round(width)}|${text}`;
  const known = wrapped.get(key);
  if (known) return known;
  const out: string[] = [];
  for (const row of text.replace(/\r/g, "").replace(/\t/g, "  ").split("\n")) {
    let line = "";
    for (const word of row.split(/(?<= )/)) {
      if (line && widthOf((line + word).trimEnd(), size, weight) > width) { out.push(line.trimEnd()); line = ""; }
      let rest = word;
      // A word longer than the line is cut where it has to be.
      while (rest.length > 1 && widthOf(rest.trimEnd(), size, weight) > width) {
        let n = rest.length - 1;
        while (n > 1 && widthOf(rest.slice(0, n), size, weight) > width) n--;
        out.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      line += rest;
    }
    out.push(line.trimEnd());
  }
  if (wrapped.size > 3000) wrapped.clear();
  wrapped.set(key, out);
  return out;
}
const clip = (lines: string[], max: number) => (lines.length <= max ? lines : [...lines.slice(0, max - 1), `${lines[max - 1].slice(0, -1)}…`]);

export interface TextLayout { lines: string[]; size: number; x: number; y: number; w: number; h: number; weight: number; anchor: "start" | "middle" }
const SIZES = [22, 18, 16, 14, 12];
/** Part of a shape that text may use: a diamond or ellipse has less room than its box. */
const roomIn = (i: Pick<BoardItem, "type" | "w" | "h">): Box => {
  const f = i.type === "ellipse" ? 0.72 : i.type === "diamond" ? 0.56 : 1;
  const [w, h] = [Math.max(20, i.w * f - (f === 1 ? PAD * 2 : 8)), Math.max(16, i.h * f - (f === 1 ? PAD * 2 : 8))];
  return { x: (i.w - w) / 2, y: (i.h - h) / 2, w, h };
};
/** Loose text keeps its size in points[0]; notes and shapes pick the largest size that fits. */
export const textSize = (i: Pick<BoardItem, "points">) => Math.max(8, Math.min(200, i.points[0] || 20));
export function layoutText(item: Pick<BoardItem, "type" | "w" | "h" | "points">, text: string): TextLayout {
  if (item.type === "text") {
    const size = textSize(item);
    const weight = size >= 28 ? 600 : 400;
    return { lines: wrap(text, item.w, size, weight), size, weight, x: 0, y: 0, w: item.w, h: item.h, anchor: "start" };
  }
  const room = roomIn(item);
  let size = SIZES[SIZES.length - 1];
  let lines: string[] = [];
  for (const s of SIZES) { size = s; lines = wrap(text, room.w, s); if (lines.length * s * LINE <= room.h) break; }
  lines = clip(lines, Math.max(1, Math.floor(room.h / (size * LINE))));
  if (item.type === "note") return { lines, size, weight: 400, ...room, anchor: "start" };
  const h = lines.length * size * LINE;
  return { lines, size, weight: 400, x: room.x, y: item.h / 2 - h / 2, w: room.w, h, anchor: "middle" };
}
export const textHeight = (item: BoardItem, text: string) => Math.ceil(wrap(text || " ", item.w, textSize(item), textSize(item) >= 28 ? 600 : 400).length * textSize(item) * LINE);
const textMarks = (l: TextLayout, fill: string): Mark[] =>
  l.lines.flatMap((text, i) => (text ? [{ text, x: l.anchor === "middle" ? l.x + l.w / 2 : l.x, y: l.y + (i + 0.5) * l.size * LINE + l.size * 0.36, size: l.size, weight: l.weight, fill, anchor: l.anchor }] : []));

const rect = (w: number, h: number, r: number, x = 0, y = 0) =>
  `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
const oval = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
export function outline(type: BoardItem["type"], w: number, h: number): string {
  if (type === "ellipse") return oval(w / 2, h / 2, w / 2, h / 2);
  if (type === "diamond") return `M${w / 2} 0L${w} ${h / 2}L${w / 2} ${h}L0 ${h / 2}Z`;
  return rect(w, h, Math.min(type === "note" ? 4 : 8, w / 2, h / 2));
}
export function strokePath(p: number[]): string {
  if (p.length < 4) return `M${p[0]} ${p[1]}l0.1 0`;
  if (p.length === 4) return `M${p[0]} ${p[1]}L${p[2]} ${p[3]}`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`;
  return `${d}L${p[p.length - 2]} ${p[p.length - 1]}`;
}
export const linePath = ([x1, y1, x2, y2]: Ends) => `M${x1} ${y1}L${x2} ${y2}`;
function headPath([x1, y1, x2, y2]: Ends) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const size = Math.min(14, Math.max(6, Math.hypot(x2 - x1, y2 - y1) / 3));
  const at = (turn: number) => `${x2 - size * Math.cos(a + turn)} ${y2 - size * Math.sin(a + turn)}`;
  return `M${at(0.5)}L${x2} ${y2}L${at(-0.5)}`;
}

function cardMarks(i: BoardItem, card: Card, p: Palette): Mark[] {
  const frame: Mark = { d: rect(i.w, i.h, 10), fill: p.surface, stroke: p.border, width: 1 };
  const w = i.w - PAD * 2;
  if (card.gone) return [frame, ...textMarks({ lines: wrap("This task was deleted", w, 13), size: 13, weight: 400, x: PAD, y: PAD, w, h: i.h, anchor: "start" }, p.soft)];
  const rows = Math.max(1, Math.floor((i.h - PAD * 2 - 20) / (14 * LINE)));
  const title = clip(wrap(card.title, w, 14, 600), rows);
  const y = i.h - PAD - 6;
  const dot: Mark[] = [{ d: oval(PAD + 5, y, 5, 5), fill: card.kind === "done" ? card.color : undefined, stroke: card.color, width: 2 }];
  if (card.kind === "active") dot.push({ d: `M${PAD + 5} ${y - 2.8}a2.8 2.8 0 0 1 0 5.6Z`, fill: card.color });
  if (card.kind === "done") dot.push({ d: `M${PAD + 2.8} ${y}l1.6 1.7 2.9-3.2`, stroke: "#ffffff", width: 1.5 });
  const foot = clip(wrap(`${card.status}${card.meta}`, w - 18, 12), 1);
  return [
    frame, ...textMarks({ lines: title, size: 14, weight: 600, x: PAD, y: PAD - 2, w, h: 0, anchor: "start" }, p.ink), ...dot,
    ...textMarks({ lines: foot, size: 12, weight: 400, x: PAD + 18, y: y - 6 * LINE, w: w - 18, h: 0, anchor: "start" }, card.late ? p.danger : p.soft),
  ];
}

/** Marks for one item, relative to its x and y. Arrows are the exception: theirs are board positions. */
export function marksOf(i: BoardItem, p: Palette, more: { ends?: Ends; card?: Card; hideText?: boolean } = {}): Mark[] {
  const tone = toneOf(p, i.color);
  const text = more.hideText ? "" : i.text;
  switch (i.type) {
    case "note": return [{ d: outline("note", i.w, i.h), fill: tone.fill, stroke: tone.edge, width: 1 }, ...textMarks(layoutText(i, text), p.ink)];
    case "rect": case "ellipse": case "diamond": return [{ d: outline(i.type, i.w, i.h), fill: tone.fill, stroke: tone.line, width: 1.5 }, ...textMarks(layoutText(i, text), p.ink)];
    case "text": return textMarks(layoutText(i, text), tone.line);
    case "pen": return [{ d: strokePath(i.points), stroke: tone.line, width: 3 }];
    case "task": return cardMarks(i, more.card ?? { title: i.text || "Task", status: "", color: p.soft, kind: "open", meta: "", late: false, gone: true }, p);
    case "arrow": {
      const e = more.ends ?? (i.points as Ends);
      const marks: Mark[] = [{ d: linePath(e), stroke: tone.line, width: 2 }, { d: headPath(e), stroke: tone.line, width: 2 }];
      if (!text.trim()) return marks;
      const l = arrowLabel(e, text);
      return [...marks, { d: rect(l.w, l.h, 4, l.x, l.y), fill: p.canvas }, ...textMarks({ ...l, y: l.y + 3 }, p.ink)];
    }
  }
}
/** The label sits in the middle of the line. */
export function arrowLabel([x1, y1, x2, y2]: Ends, text: string): TextLayout {
  const lines = clip(wrap(text.trim(), 180, 13), 3);
  const w = Math.max(...lines.map((l) => widthOf(l, 13, 400)), 8) + 12;
  const h = lines.length * 13 * LINE + 6;
  return { lines, size: 13, weight: 400, anchor: "middle", x: (x1 + x2) / 2 - w / 2, y: (y1 + y2) / 2 - h / 2, w, h };
}
