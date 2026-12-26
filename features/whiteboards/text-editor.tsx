"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { BoardItem } from "@/lib/types";
import type { Ends, View } from "./geometry";
import { PALETTE, toneOf, type Theme } from "./palette";
import { arrowLabel, layoutText, textHeight } from "./shapes";

/**
 * Edits an item's text in place. What you type lives here until you finish, so a teammate's change to the board
 * can't replace it. It is also saved whenever you pause, in case the tab closes.
 */
export function TextEditor({ item, ends, view, theme, onPause, onDone }: { item: BoardItem; ends?: Ends; view: View; theme: Theme; onPause: (text: string) => void; onDone: (text: string, back: boolean) => void }) {
  const [text, setText] = useState(item.text);
  const box = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const dirty = text !== item.text;
  const pause = useEffectEvent(() => { if (dirty && !done.current) onPause(text); });
  useEffect(() => {
    const el = box.current!;
    el.focus({ preventScroll: true });
    el.select();
    return () => pause();
  }, []);
  useEffect(() => {
    const t = setTimeout(() => pause(), 1200);
    return () => clearTimeout(t);
  }, [text]);
  const finish = (back: boolean) => { if (!done.current) { done.current = true; onDone(text, back); } };

  const p = PALETTE[theme];
  const l = ends ? { ...arrowLabel(ends, text || "Label"), lines: [""], x: (ends[0] + ends[2]) / 2 - 90, w: 180 } : layoutText(item, text || " ");
  const h = item.type === "text" ? textHeight(item, text) : l.h;
  const [x, y] = ends ? [0, 0] : [item.x, item.y];
  return (
    <textarea ref={box} value={text} maxLength={10_000} aria-label={ends ? "Arrow label" : "Text"} placeholder={ends ? "Label" : "Type here"} spellCheck
      onChange={(e) => setText(e.target.value)} onBlur={() => finish(false)}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); finish(true); } }}
      className="absolute top-0 left-0 resize-none overflow-hidden bg-transparent outline-none select-text"
      style={{
        width: l.w, height: h + 4, padding: ends ? "3px 0" : 0, transformOrigin: "0 0", transform: `translate(${(x + l.x) * view.k + view.x}px, ${(y + l.y) * view.k + view.y}px) scale(${view.k})`,
        fontSize: l.size, lineHeight: 1.3, fontWeight: l.weight, textAlign: l.anchor === "middle" ? "center" : "left", color: item.type === "text" ? toneOf(p, item.color).line : p.ink, background: ends ? p.canvas : undefined,
      }} />
  );
}
