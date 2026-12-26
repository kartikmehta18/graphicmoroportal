"use client";
import type { MouseEvent, ReactNode } from "react";
import { CalendarOff, CircleCheck, TrendingUp, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { setParam, useHref } from "@/lib/nav";
import { percent, type GoalState } from "./progress";

const STATES: Record<GoalState, { label: string; icon: LucideIcon; tone: string }> = {
  done: { label: "Done", icon: CircleCheck, tone: "bg-brand text-on-brand" },
  ontrack: { label: "On track", icon: TrendingUp, tone: "bg-sunken text-ink" },
  behind: { label: "Behind", icon: TriangleAlert, tone: "bg-danger-soft text-danger" },
  undated: { label: "No due date", icon: CalendarOff, tone: "text-ink-3" },
};
export function StateBadge({ state }: { state: GoalState }) {
  const { label, icon: Icon, tone } = STATES[state];
  return <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap", tone)}><Icon className="size-3.5" aria-hidden />{label}</span>;
}
/** Goals share one page, so a plain click only changes the address. New-tab clicks work as usual. */
export function GoalLink({ id, className, children }: { id: string | null; className?: string; children: ReactNode }) {
  const href = useHref();
  const go = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setParam("goal", id);
  };
  return <a href={href(id ? `goals?goal=${id}` : "goals")} onClick={go} className={className}>{children}</a>;
}
/** `used` draws a mark where progress would be if it kept pace with the calendar. */
export function ProgressBar({ value, used, label, className }: { value: number; used?: number | null; label: string; className?: string }) {
  const text = `${percent(value)}% done${used ? `, ${percent(used)}% of the time has passed` : ""}`;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(value)} aria-valuetext={text} title={text} className={cn("relative h-2", className)}>
      <span className="absolute inset-0 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-brand transition-[width]" style={{ width: `${value * 100}%` }} /></span>
      {!!used && used < 1 && <span className="absolute -top-1 -bottom-1 w-1 -translate-x-1/2 rounded-full border border-surface bg-ink-2" style={{ left: `${used * 100}%` }} />}
    </div>
  );
}
export function HowItWorks() {
  return (
    <details className="text-[13px] text-ink-2">
      <summary className="w-fit rounded font-medium">How progress and state are worked out</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Progress is the average of a goal’s targets. Each target counts the same.</li>
        <li>The small mark on the bar is the share of days that have passed between the start and due dates.</li>
        <li>On track: progress is at most 10 points behind that mark.</li>
        <li>Behind: it is further back than that, or the due date has passed and something is still open.</li>
        <li>Done: every target is reached.</li>
      </ul>
    </details>
  );
}
