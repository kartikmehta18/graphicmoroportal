import type { BoardItem } from "@/lib/types";
import { safeName } from "../docs/files";
import { endsBox, endsOf, union } from "./geometry";
import { PALETTE, type Theme } from "./palette";
import { fontFamily, marksOf, type Card, type Mark } from "./shapes";

const EDGE = 40;
const MAX_SIDE = 8000;

function drawing(items: BoardItem[], byId: Map<string, BoardItem>, cards: Map<string, Card>, theme: Theme) {
  const parts = items.map((i) => {
    const ends = i.type === "arrow" ? endsOf(i, byId) : undefined;
    return { x: ends ? 0 : i.x, y: ends ? 0 : i.y, box: ends ? endsBox(ends) : i, marks: marksOf(i, PALETTE[theme], { ends, card: i.taskId ? cards.get(i.taskId) : undefined }) };
  });
  const b = union(parts.map((p) => p.box)) ?? { x: 0, y: 0, w: 1, h: 1 };
  return { parts, x: b.x - EDGE, y: b.y - EDGE, w: Math.ceil(b.w + EDGE * 2), h: Math.ceil(b.h + EDGE * 2) };
}
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const markSvg = (m: Mark) => "d" in m
  ? `<path d="${m.d}" fill="${m.fill ?? "none"}"${m.stroke ? ` stroke="${m.stroke}" stroke-width="${m.width}" stroke-linecap="round" stroke-linejoin="round"` : ""}/>`
  : `<text x="${m.x}" y="${m.y}" font-size="${m.size}" font-weight="${m.weight}" fill="${m.fill}" text-anchor="${m.anchor}" xml:space="preserve">${esc(m.text)}</text>`;

function toSvg(d: ReturnType<typeof drawing>, theme: Theme, title: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${d.x} ${d.y} ${d.w} ${d.h}" width="${d.w}" height="${d.h}" font-family="Inter, 'Segoe UI', Helvetica, Arial, sans-serif"><title>${esc(title)}</title><rect x="${d.x}" y="${d.y}" width="${d.w}" height="${d.h}" fill="${PALETTE[theme].canvas}"/>${d.parts.map((p) => `<g transform="translate(${p.x} ${p.y})">${p.marks.map(markSvg).join("")}</g>`).join("")}</svg>`;
}
/** Drawn mark by mark instead of from the SVG, because an SVG picture can't use the page's font. */
function toPng(d: ReturnType<typeof drawing>, theme: Theme): Promise<Blob | null> {
  const k = Math.min(2, MAX_SIDE / d.w, MAX_SIDE / d.h);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(d.w * k));
  canvas.height = Math.max(1, Math.round(d.h * k));
  const c = canvas.getContext("2d")!;
  c.fillStyle = PALETTE[theme].canvas;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.lineCap = c.lineJoin = "round";
  for (const p of d.parts) {
    c.setTransform(k, 0, 0, k, (p.x - d.x) * k, (p.y - d.y) * k);
    for (const m of p.marks) {
      if ("d" in m) {
        const path = new Path2D(m.d);
        if (m.fill) { c.fillStyle = m.fill; c.fill(path); }
        if (m.stroke) { c.strokeStyle = m.stroke; c.lineWidth = m.width ?? 1; c.stroke(path); }
      } else {
        c.font = `${m.weight} ${m.size}px ${fontFamily()}`;
        c.textAlign = m.anchor === "middle" ? "center" : "left";
        c.fillStyle = m.fill;
        c.fillText(m.text, m.x, m.y);
      }
    }
  }
  return new Promise((done) => canvas.toBlob(done, "image/png"));
}

export async function exportBoard(kind: "png" | "svg", name: string, items: BoardItem[], byId: Map<string, BoardItem>, cards: Map<string, Card>, theme: Theme) {
  const d = drawing(items, byId, cards, theme);
  const blob = kind === "svg" ? new Blob([toSvg(d, theme, name)], { type: "image/svg+xml" }) : await toPng(d, theme);
  if (!blob) throw new Error("The picture could not be made.");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeName(name)}.${kind}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
