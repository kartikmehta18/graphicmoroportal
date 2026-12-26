"use client";
import { memo } from "react";
import type { BoardItem } from "@/lib/types";
import type { Ends } from "./geometry";
import { PALETTE, type Theme } from "./palette";
import { fontFamily, linePath, marksOf, strokePath, type Card } from "./shapes";

export interface ItemViewProps { item: BoardItem; theme: Theme; ends?: Ends; card?: Card; hideText?: boolean }

const same = (a: unknown, b: unknown) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]));
const sameFields = (a: object | undefined, b: object | undefined) => a === b || (!!a && !!b && Object.entries(a).every(([k, v]) => same(v, b[k as keyof typeof b])));
/** Every snapshot brings new objects, so items are compared by value and only the changed ones draw again. */
const unchanged = (a: ItemViewProps, b: ItemViewProps) =>
  a.theme === b.theme && a.hideText === b.hideText && same(a.ends, b.ends) && sameFields(a.card, b.card) && sameFields({ ...a.item, x: 0, y: 0, z: 0 }, { ...b.item, x: 0, y: 0, z: 0 });

const Body = memo(function Body({ item, theme, ends, card, hideText }: ItemViewProps) {
  const palette = PALETTE[theme];
  return (
    <>
      {item.type === "arrow" && ends && <path d={linePath(ends)} stroke="transparent" strokeWidth={18} fill="none" />}
      {item.type === "pen" && <path d={strokePath(item.points)} stroke="transparent" strokeWidth={16} fill="none" />}
      {item.type === "text" && <rect width={item.w} height={item.h} fill="transparent" />}
      {marksOf(item, palette, { ends, card, hideText }).map((m, i) => "d" in m
        ? <path key={i} d={m.d} fill={m.fill ?? "none"} stroke={m.stroke} strokeWidth={m.width} strokeLinecap="round" strokeLinejoin="round" />
        : <text key={i} x={m.x} y={m.y} fontSize={m.size} fontWeight={m.weight} fill={m.fill} textAnchor={m.anchor} fontFamily={fontFamily()} style={{ whiteSpace: "pre" }}>{m.text}</text>)}
    </>
  );
}, unchanged);

/** Moving an item only changes the transform; its text is not laid out again. */
export const ItemView = memo(function ItemView(p: ItemViewProps) {
  return <g data-id={p.item.id} transform={p.item.type === "arrow" ? undefined : `translate(${p.item.x} ${p.item.y})`}><Body {...p} /></g>;
}, (a, b) => a.item.x === b.item.x && a.item.y === b.item.y && a.item.id === b.item.id && unchanged(a, b));
