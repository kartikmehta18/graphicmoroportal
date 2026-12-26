"use client";
import { memo } from "react";
import type { BoardItem } from "@/lib/types";
import type { Ends } from "./geometry";
import { PALETTE, type Theme } from "./palette";
import { fontFamily, linePath, marksOf, strokePath, type Card } from "./shapes";

export interface ItemViewProps { item: BoardItem; theme: Theme; ends?: Ends; card?: Card; hideText?: boolean }

const sameList = (a?: number[], b?: number[]) => a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));
const sameCard = (a?: Card, b?: Card) => a === b || (!!a && !!b && (Object.keys(a) as (keyof Card)[]).every((k) => a[k] === b[k]));
/** Every snapshot brings new objects, so items are compared by value and only the changed ones draw again. Position is not part of it. */
const unchanged = ({ item: a, ...p }: ItemViewProps, { item: b, ...q }: ItemViewProps) =>
  (a === b || (a.type === b.type && a.w === b.w && a.h === b.h && a.color === b.color && a.text === b.text && sameList(a.points, b.points)))
  && p.theme === q.theme && p.hideText === q.hideText && sameList(p.ends, q.ends) && sameCard(p.card, q.card);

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
