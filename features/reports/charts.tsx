"use client";
import { useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ChartNoAxesColumn, Table2 } from "lucide-react";
import { Button } from "@/components/ui/controls";
import { cn } from "@/lib/cn";
import { axis } from "./report-data";

export interface TableData { head: string[]; rows: (string | number)[][] }

/** Title, one line on how to read it, and the chart or the same numbers as a table. */
export function ChartCard({ title, note, table, empty, wide, children }: { title: string; note?: ReactNode; table: TableData; /** Shown in place of the chart when there is no data. */ empty?: ReactNode; wide?: boolean; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col rounded-xl border border-line bg-surface p-4", wide && "lg:col-span-2")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="font-display text-base leading-snug font-semibold">{title}</h2>{note && <p className="text-[13px] text-ink-3">{note}</p>}</div>
        {!empty && <Button size="sm" variant="ghost" icon={asTable ? ChartNoAxesColumn : Table2} aria-label={asTable ? `Show ${title} as a chart` : `Show ${title} as a table`} onClick={() => setAsTable(!asTable)}>{asTable ? "Chart" : "Table"}</Button>}
      </div>
      <div className="mt-3 min-w-0">
        {empty ? <p className="py-4 text-sm text-ink-3">{empty}</p> : asTable ? (
          <div className="max-h-64 overflow-auto">
            <table className="w-full border-collapse text-[13px]">
              <caption className="sr-only">{title}</caption>
              <thead><tr>{table.head.map((h, i) => <th key={h} scope="col" className={cn("sticky top-0 border-b border-line bg-surface py-1.5 font-medium text-ink-3", i ? "pl-3 text-right" : "text-left")}>{h}</th>)}</tr></thead>
              <tbody>{table.rows.map((r, i) => <tr key={i} className="border-b border-line last:border-0">{r.map((c, j) => j ? <td key={j} className="py-1.5 pl-3 text-right tabular-nums">{c}</td> : <th key={j} scope="row" className="py-1.5 text-left font-normal">{c}</th>)}</tr>)}</tbody>
            </table>
          </div>
        ) : children}
      </div>
    </section>
  );
}

interface TipState { x: number; y: number; body: ReactNode }
/** Hover and focus details. They repeat what the labels and the table say, so they are hidden from screen readers. */
function useTip() {
  const [tip, setTip] = useState<TipState | null>(null);
  const place = (el: Element, x: number, y: number, body: ReactNode) => {
    const box = el.closest("[data-chart]")!.getBoundingClientRect();
    setTip({ x: Math.max(80, Math.min(x - box.left, box.width - 80)), y: y - box.top, body });
  };
  return {
    bind: (body: ReactNode) => ({
      onPointerMove: (e: PointerEvent) => place(e.currentTarget, e.clientX, e.clientY, body),
      onPointerLeave: () => setTip(null),
      onFocus: (e: FocusEvent) => { const r = e.currentTarget.getBoundingClientRect(); place(e.currentTarget, r.left + r.width / 2, r.top, body); },
      onBlur: () => setTip(null),
    }),
    node: tip && <Tip x={tip.x} y={tip.y}>{tip.body}</Tip>,
  };
}
const Tip = ({ x, y, children }: { x: number; y: number; children: ReactNode }) => (
  <div aria-hidden className="pointer-events-none absolute z-20 w-max max-w-56 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink-2 shadow-pop" style={{ left: x, top: y - 10 }}>{children}</div>
);
const TipText = ({ value, text }: { value: string; text: string }) => <><span className="block text-sm font-semibold text-ink">{value}</span>{text}</>;

const SHOWN = 8;
function useMore<T>(rows: T[]) {
  const [all, setAll] = useState(false);
  return {
    list: all ? rows : rows.slice(0, SHOWN),
    more: rows.length > SHOWN && <button type="button" className="mt-2 text-[13px] font-medium text-brand-ink hover:underline" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>,
  };
}
const ROW = "w-full items-center rounded-md px-1.5 py-1 text-left hover:bg-sunken";

export interface BarRow { id: string; label: string; before?: ReactNode; value: number; /** Number at the tip. */ text: string; detail: string; onSelect: () => void }
/** Horizontal bars, one per row, all in one color: the row label says what each one is. */
export function Bars({ rows, tone = "brand", max: cap }: { rows: BarRow[]; tone?: "brand" | "danger"; /** Fixed full width, for shares of a whole. */ max?: number }) {
  const { bind, node } = useTip();
  const { list, more } = useMore(rows);
  const max = cap ?? Math.max(...rows.map((r) => r.value), 0);
  return (
    <div data-chart className="relative">
      <ul>{list.map((r) => (
        <li key={r.id}>
          <button type="button" onClick={r.onSelect} aria-label={`${r.label}: ${r.text}. ${r.detail}`} className={cn(ROW, "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3")} {...bind(<TipText value={r.text} text={`${r.label}. ${r.detail}`} />)}>
            <span className="flex min-w-0 items-center gap-2 text-[13px]">{r.before}<span className="truncate">{r.label}</span></span>
            <span className="flex items-center gap-2">
              <span className={cn("flex-1", cap !== undefined && "rounded-r bg-sunken")}><span className={cn("block h-3 rounded-r", tone === "danger" ? "bg-danger" : "bg-brand")} style={{ width: max && r.value ? `max(3px, ${(r.value / max) * 100}%)` : 0 }} /></span>
              <span className={cn("shrink-0 text-right text-[13px] font-medium tabular-nums", cap === undefined ? "min-w-10" : "min-w-16")}>{r.text}</span>
            </span>
          </button>
        </li>
      ))}</ul>
      {more}{node}
    </div>
  );
}

export interface PairRow { id: string; label: string; before?: ReactNode; values: [number, number]; texts: [string, string]; detail: string; onSelect: () => void }
/** Two measures side by side, each on its own scale and under its own heading. */
export function PairBars({ rows, heads, first = "Person" }: { rows: PairRow[]; heads: [string, string]; first?: string }) {
  const { bind, node } = useTip();
  const { list, more } = useMore(rows);
  const max = [0, 1].map((i) => Math.max(...rows.map((r) => r.values[i]), 0));
  const COLS = "grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]";
  return (
    <div data-chart className="relative">
      <div aria-hidden className={cn(COLS, "px-1.5 pb-1 text-xs text-ink-3")}><span className="hidden sm:block">{first}</span><span>{heads[0]}</span><span>{heads[1]}</span></div>
      <ul>{list.map((r) => (
        <li key={r.id}>
          <button type="button" onClick={r.onSelect} aria-label={`${r.label}: ${heads[0].toLowerCase()} ${r.texts[0]}, ${heads[1].toLowerCase()} ${r.texts[1]}. ${r.detail}`} className={cn(ROW, COLS)} {...bind(<><span className="block font-semibold text-ink">{r.label}</span>{r.detail}</>)}>
            <span className="col-span-2 flex min-w-0 items-center gap-2 text-[13px] sm:col-span-1">{r.before}<span className="truncate">{r.label}</span></span>
            {([0, 1] as const).map((i) => (
              <span key={i} className="flex items-center gap-2">
                <span className="flex-1"><span className="block h-3 rounded-r bg-brand" style={{ width: max[i] && r.values[i] ? `max(3px, ${(r.values[i] / max[i]) * 100}%)` : 0 }} /></span>
                <span className="min-w-9 shrink-0 text-right text-[13px] font-medium tabular-nums">{r.texts[i]}</span>
              </span>
            ))}
          </button>
        </li>
      ))}</ul>
      {more}{node}
    </div>
  );
}

const Grid = ({ ticks }: { ticks: number[] }) => {
  const top = ticks[ticks.length - 1];
  return <>{ticks.map((t) => <div key={t} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(t / top) * 100}%` }}><span className="absolute right-full -translate-y-1/2 pr-2 text-xs tabular-nums text-ink-3">{t}</span></div>)}</>;
};

export interface Column { id: string; label: string; long: string; value: number; onSelect: () => void }
/** One column per day or week. */
export function Columns({ items, unit }: { items: Column[]; unit: (n: number) => string }) {
  const { bind, node } = useTip();
  const ticks = axis(Math.max(...items.map((i) => i.value)));
  const top = ticks[ticks.length - 1];
  const skip = Math.ceil(items.length / 8);
  return (
    <div data-chart className="relative pt-3">
      <div className="ml-8">
        <div className="relative h-40">
          <Grid ticks={ticks} />
          <ul className="absolute inset-0 flex">
            {items.map((c) => (
              <li key={c.id} className="flex-1">
                <button type="button" onClick={c.onSelect} aria-label={`${c.long}: ${unit(c.value)}`} className="group flex h-full w-full items-end justify-center rounded-md px-0.5" {...bind(<TipText value={unit(c.value)} text={c.long} />)}>
                  <span className="w-full max-w-6 rounded-t bg-brand group-hover:bg-brand-hover" style={{ height: c.value ? `${(c.value / top) * 100}%` : 0 }} />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div aria-hidden className="mt-1.5 flex text-xs text-ink-3">{items.map((c, i) => <span key={c.id} className="w-0 flex-1 text-center whitespace-nowrap">{i % skip === 0 ? <span className="inline-block -mx-4">{c.label}</span> : null}</span>)}</div>
      </div>
      {node}
    </div>
  );
}

export interface FlowPoint { day: string; label: string; created: number; finished: number; createdToday: number; finishedToday: number }
/** Finished is the point and wears the brand color; created is gray context. The dashes tell them apart without color, in any theme. */
const SERIES = [
  { key: "created", name: "Created", stroke: "var(--ink-3)", dash: "5 4", line: "border-ink-3 border-dashed", dot: "bg-ink-3" },
  { key: "finished", name: "Finished", stroke: "var(--brand)", dash: undefined, line: "border-brand", dot: "bg-brand" },
] as const;
/** Running totals. The crosshair follows the pointer; arrow keys move it too. */
export function FlowLines({ points }: { points: FlowPoint[] }) {
  const [at, setAt] = useState<number | null>(null);
  const last = points.length - 1;
  const ticks = axis(Math.max(points[last].created, points[last].finished));
  const top = ticks[ticks.length - 1];
  const x = (i: number) => (last ? (i / last) * 100 : 50);
  const y = (v: number) => 100 - (v / top) * 100;
  const p = points[at ?? last];
  const move = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last)))); };
  const key = (e: KeyboardEvent) => {
    const to = { ArrowLeft: (at ?? last) - 1, ArrowRight: (at ?? last) + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(Math.max(0, Math.min(last, to)));
  };
  // Two labels need about 16 of the 176 pixels between them; closer than that, the legend and crosshair carry the values.
  const apart = Math.abs(y(points[last].created) - y(points[last].finished)) > 10;
  const marks = [...new Set([0, 1, 2, 3, 4].map((n) => Math.round((n / 4) * last)))];
  return (
    <div>
      <ul className="mb-3 flex gap-4 text-[13px] text-ink-2">{SERIES.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span aria-hidden className={cn("w-5 border-t-2", s.line)} />{s.name}</li>)}</ul>
      <div className="mr-16 ml-8">
        <div role="slider" tabIndex={0} aria-label="Created and finished tasks, running totals by day. Use the arrow keys to read each day." aria-valuemin={0} aria-valuemax={last} aria-valuenow={at ?? last} aria-valuetext={`${p.label}: ${p.created} created, ${p.finished} finished`}
          className="relative h-44 touch-pan-y" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onFocus={() => setAt((i) => i ?? last)} onBlur={() => setAt(null)}>
          <Grid ticks={ticks} />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            {SERIES.map((s) => <polyline key={s.key} points={points.map((q, i) => `${x(i)},${y(q[s.key])}`).join(" ")} fill="none" stroke={s.stroke} strokeWidth="2" strokeLinejoin="round" strokeDasharray={s.dash} vectorEffect="non-scaling-stroke" />)}
          </svg>
          {at !== null && <span aria-hidden className="absolute inset-y-0 w-px bg-line-strong" style={{ left: `${x(at)}%` }} />}
          {SERIES.map((s) => <span key={s.key} aria-hidden className={cn("absolute size-2.5 -translate-1/2 rounded-full ring-2 ring-surface", s.dot)} style={{ left: `${x(at ?? last)}%`, top: `${y(p[s.key])}%` }} />)}
          {apart && SERIES.map((s) => <span key={s.key} aria-hidden className="absolute left-full -translate-y-1/2 pl-2.5 text-xs whitespace-nowrap text-ink-2" style={{ top: `${y(points[last][s.key])}%` }}>{s.name}</span>)}
          {at !== null && (
            <div aria-hidden className={cn("pointer-events-none absolute top-1 z-20 w-max rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink-2 shadow-pop", x(at) > 50 ? "-translate-x-full" : "")} style={{ left: `calc(${x(at)}% + ${x(at) > 50 ? -10 : 10}px)` }}>
              <span className="mb-0.5 block text-ink-3">{p.label}</span>
              {SERIES.map((s) => <span key={s.key} className="flex items-center gap-1.5"><span className={cn("w-4 border-t-2", s.line)} /><b className="text-sm font-semibold text-ink">{p[s.key]}</b>{s.name.toLowerCase()}, {p[`${s.key}Today`]} that day</span>)}
            </div>
          )}
        </div>
        <div aria-hidden className="relative mt-1.5 h-4 text-xs text-ink-3">{marks.map((i) => <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(i)}%` }}>{points[i].label}</span>)}</div>
      </div>
    </div>
  );
}
