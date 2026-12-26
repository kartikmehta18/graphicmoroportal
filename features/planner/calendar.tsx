"use client";
import { useState, type ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";
import { eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/controls";
import { Popover } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { fromDay, toDay } from "@/lib/dates";
import type { Day, Post } from "@/lib/types";
import { byTime, postState, postTime } from "./post-helpers";
import { PostChip, StateIcon } from "./post-bits";

const WEEK = { weekStartsOn: 1 } as const;
interface CalendarProps { posts: Post[]; anchor: Day; now: number; onCreate: (d: Day) => void }

export function groupByDay(posts: Post[]) {
  const out = new Map<Day, Post[]>();
  for (const p of [...posts].sort(byTime)) {
    const at = postTime(p);
    if (at) out.set(toDay(at), [...(out.get(toDay(at)) ?? []), p]);
  }
  return out;
}
function DayBox({ day, label, className, children }: { day: Day; label: string; className?: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}` });
  return <section ref={setNodeRef} aria-label={label} data-day={day} className={cn("group relative min-w-0", className, isOver && "bg-brand-soft ring-2 ring-brand ring-inset")}>{children}</section>;
}
const DayNumber = ({ day, now }: { day: Day; now: number }) => (
  <span className={cn("inline-flex size-6 items-center justify-center rounded-full text-xs", day === toDay(now) && "bg-brand font-bold text-on-brand")}>{fromDay(day).getDate()}</span>
);
const AddButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" aria-label={`New post on ${label}`} title="New post" onClick={onClick} className="flex size-6 items-center justify-center rounded-md text-ink-3 opacity-0 group-hover:opacity-100 hover:bg-sunken hover:text-ink focus-visible:opacity-100 [@media(hover:none)]:opacity-100"><Plus className="size-3.5" aria-hidden /></button>
);

export function MonthView({ posts, anchor, now, onCreate }: CalendarProps) {
  const month = fromDay(anchor);
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), WEEK), end: endOfWeek(endOfMonth(month), WEEK) }).map(toDay);
  const byDay = groupByDay(posts);
  // On a phone the cells only hold markers; the chosen day is listed underneath.
  const [picked, setPicked] = useState<Day | null>(null);
  const focus = picked && days.includes(picked) ? picked : days.includes(toDay(now)) && isSameMonth(now, month) ? toDay(now) : toDay(startOfMonth(month));
  const list = byDay.get(focus) ?? [];
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-line bg-line">
        <div aria-hidden className="grid grid-cols-7 border-b border-line bg-surface text-xs text-ink-3">
          {days.slice(0, 7).map((d) => <span key={d} className="px-2 py-1.5">{format(fromDay(d), "EEE")}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-px">
          {days.map((d) => {
            const items = byDay.get(d) ?? [];
            const label = format(fromDay(d), "EEEE d MMMM");
            const shown = items.length > 3 ? items.slice(0, 2) : items;
            return (
              <DayBox key={d} day={d} label={label} className={cn("min-h-14 p-1 sm:min-h-28", isSameMonth(fromDay(d), month) ? "bg-surface" : "bg-canvas text-ink-3")}>
                <div className="hidden items-center justify-between sm:flex"><DayNumber day={d} now={now} /><AddButton label={label} onClick={() => onCreate(d)} /></div>
                <div className="mt-1 hidden space-y-1 sm:block">
                  {shown.map((p) => <PostChip key={p.id} post={p} now={now} />)}
                  {items.length > shown.length && (
                    <Popover label={`More posts on ${label}`} className="w-64 space-y-1 p-2" trigger={(p) => <button type="button" {...p} className="rounded-md px-1.5 py-0.5 text-xs font-medium text-ink-2 hover:bg-sunken">{items.length - shown.length} more</button>}>
                      {items.slice(shown.length).map((p) => <PostChip key={p.id} post={p} now={now} roomy />)}
                    </Popover>
                  )}
                </div>
                <button type="button" aria-pressed={d === focus} aria-label={`${label}, ${items.length} ${items.length === 1 ? "post" : "posts"}`} onClick={() => setPicked(d)}
                  className={cn("absolute inset-0 flex flex-col items-center gap-0.5 pt-1 sm:hidden", d === focus && "bg-brand-soft")}>
                  <DayNumber day={d} now={now} />
                  <span className="flex flex-wrap justify-center gap-0.5">{items.slice(0, 3).map((p) => <StateIcon key={p.id} state={postState(p, now)} className="size-3" />)}</span>
                </button>
              </DayBox>
            );
          })}
        </div>
      </div>
      <section aria-label={`Posts on ${format(fromDay(focus), "EEEE d MMMM")}`} className="space-y-2 sm:hidden">
        <div className="flex items-center justify-between"><h2 className="font-display text-base font-semibold">{format(fromDay(focus), "EEEE d MMMM")}</h2><Button size="sm" icon={Plus} onClick={() => onCreate(focus)}>Add</Button></div>
        {list.map((p) => <PostChip key={p.id} post={p} now={now} roomy fixed />)}
        {!list.length && <p className="text-sm text-ink-3">Nothing planned for this day.</p>}
      </section>
    </div>
  );
}

export function WeekView({ posts, anchor, now, onCreate }: CalendarProps) {
  const start = startOfWeek(fromDay(anchor), WEEK);
  const days = eachDayOfInterval({ start, end: endOfWeek(start, WEEK) }).map(toDay);
  const byDay = groupByDay(posts);
  return (
    <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-7">
      {days.map((d) => {
        const label = format(fromDay(d), "EEEE d MMMM");
        const items = byDay.get(d) ?? [];
        return (
          <DayBox key={d} day={d} label={label} className="bg-surface p-2 md:min-h-96">
            <div className="flex items-center justify-between"><h2 className="flex items-center gap-1 text-[13px] font-medium text-ink-2">{format(fromDay(d), "EEE")} <DayNumber day={d} now={now} /></h2><AddButton label={label} onClick={() => onCreate(d)} /></div>
            {items.length > 0 && <div className="mt-2 space-y-1.5">{items.map((p) => <PostChip key={p.id} post={p} now={now} roomy />)}</div>}
          </DayBox>
        );
      })}
    </div>
  );
}
