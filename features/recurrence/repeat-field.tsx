"use client";
import { useState } from "react";
import { Repeat } from "lucide-react";
import { DatePicker } from "@/components/pickers";
import { Button, Input, Select } from "@/components/ui/controls";
import { Popover, useClosePopover } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { updateTask } from "@/lib/data/tasks";
import { fromDay, today } from "@/lib/dates";
import { cleanRepeat, describeRepeat, MAX_EVERY, nextFor, WEEKDAY_NAMES, WEEKDAYS } from "@/lib/recurrence";
import type { Day, Recurrence, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { format } from "date-fns";

const fullDay = (d: Day) => format(fromDay(d), "EEE d MMM yyyy");
const WORK_WEEK = [1, 2, 3, 4, 5];
type Preset = "none" | "daily" | "weekdays" | "weekly" | "monthly" | "custom";
const PRESETS: { id: Preset; label: string }[] = [
  { id: "none", label: "Does not repeat" }, { id: "daily", label: "Every day" }, { id: "weekdays", label: "Every weekday" }, { id: "weekly", label: "Every week" }, { id: "monthly", label: "Every month" }, { id: "custom", label: "Custom" },
];
const presetOf = (r: Recurrence | null): Preset =>
  !r ? "none" : r.every > 1 ? "custom" : r.unit === "day" ? "daily" : r.unit === "month" ? "monthly" : r.weekdays.join() === WORK_WEEK.join() ? "weekdays" : "weekly";

/** What happens after this one, in a sentence. */
function nextSentence(task: Pick<Task, "dueDate" | "startDate">, r: Recurrence): string {
  const next = nextFor({ ...task, recurrence: r }, today());
  if (!next) return "This is the last one, because the next would be after the end date.";
  return `Finish it today and the next one is due ${fullDay(next)}.`;
}

/** The "Repeats" control in the task panel. */
export function RepeatField({ task }: { task: Task }) {
  const { isDone } = useWorkspace();
  const r = cleanRepeat(task.recurrence);
  return (
    <div className="min-w-0">
      <Popover label="Repeat this task" className="w-80 p-3" trigger={(p) => (
        <button type="button" {...p} aria-label={`Repeats: ${r ? describeRepeat(r) : "no"}`} className={cn("inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-md px-1.5 text-left text-[13px] text-ink-2 hover:bg-sunken", !r && "text-ink-3")}>
          <Repeat className="size-3.5 shrink-0" aria-hidden /><span className="min-w-0">{r ? describeRepeat(r) : "Does not repeat"}</span>
        </button>
      )}>
        <Editor task={task} current={r} />
      </Popover>
      {r && !isDone(task) && <p className="px-1.5 pb-1 text-xs text-ink-3">{nextSentence(task, r)}</p>}
    </div>
  );
}

function Editor({ task, current }: { task: Task; current: Recurrence | null }) {
  const { wid } = useWorkspace();
  const close = useClosePopover();
  const [preset, setPreset] = useState<Preset>(presetOf(current));
  const [r, setR] = useState<Recurrence>(current ?? { every: 1, unit: "week", weekdays: [], from: "schedule", until: null });
  const [every, setEvery] = useState(String(current?.every ?? 1));
  const patch = (p: Partial<Recurrence>) => setR((x) => ({ ...x, ...p }));
  const choose = (p: Preset) => {
    setPreset(p);
    setEvery(p === "custom" ? "2" : "1");
    if (p === "daily") patch({ every: 1, unit: "day", weekdays: [] });
    if (p === "weekdays") patch({ every: 1, unit: "week", weekdays: WORK_WEEK });
    if (p === "weekly") patch({ every: 1, unit: "week", weekdays: [] });
    if (p === "monthly") patch({ every: 1, unit: "month", weekdays: [] });
    if (p === "custom") patch({ every: 2 });
  };
  const n = Number(every);
  const badEvery = !Number.isInteger(n) || n < 1 || n > MAX_EVERY;
  const ended = !!r.until && r.until <= today();
  const repeat = cleanRepeat({ ...r, every: badEvery ? 1 : n });
  const save = () => {
    close();
    const next = preset === "none" ? null : repeat;
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    void attempt(updateTask(wid, task.id, { recurrence: next }, next ? `made this repeat: ${describeRepeat(next).replace(/^./, (c) => c.toLowerCase())}` : "stopped this from repeating"));
  };
  const row = "flex flex-wrap items-center gap-2 text-[13px]";
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (preset === "none" || (!badEvery && !ended)) save(); }}>
      <Select data-autofocus aria-label="How often" value={preset} onChange={(e) => choose(e.target.value as Preset)}>{PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select>
      {preset !== "none" && (
        <>
          {preset === "custom" && (
            <div className={row}>
              <span>Every</span>
              <Input aria-label="Number" type="number" min={1} max={MAX_EVERY} value={every} aria-invalid={badEvery || undefined} onChange={(e) => setEvery(e.target.value)} className="h-8! w-16!" />
              <Select aria-label="Unit" size="sm" value={r.unit} onChange={(e) => patch({ unit: e.target.value as Recurrence["unit"], weekdays: [] })}><option value="day">days</option><option value="week">weeks</option><option value="month">months</option></Select>
            </div>
          )}
          {badEvery && <p role="alert" className="text-xs text-danger">Use a whole number from 1 to {MAX_EVERY}.</p>}
          {r.unit === "week" && preset !== "weekdays" && (
            <fieldset>
              <legend className="mb-1 text-xs text-ink-3">On these days{r.weekdays.length ? "" : r.from === "schedule" ? " (none picked: same day as the due date)" : " (none picked: any day)"}</legend>
              <div className="flex justify-between">
                {WEEKDAYS.map((d) => {
                  const on = r.weekdays.includes(d);
                  return <button key={d} type="button" aria-pressed={on} aria-label={WEEKDAY_NAMES[d]} onClick={() => patch({ weekdays: WEEKDAYS.filter((x) => (x === d ? !on : r.weekdays.includes(x))) })}
                    className={cn("size-9 rounded-lg border text-xs font-medium", on ? "border-brand bg-brand text-on-brand" : "border-line-strong text-ink-2 hover:bg-sunken")}>{WEEKDAY_NAMES[d].slice(0, 2)}</button>;
                })}
              </div>
            </fieldset>
          )}
          <label className={row}><span className="w-16 text-ink-3">Counts from</span>
            <Select aria-label="Counts from" size="sm" className="min-w-0 flex-1" value={r.from} onChange={(e) => patch({ from: e.target.value as Recurrence["from"] })}><option value="schedule">the due date</option><option value="completion">the day it is finished</option></Select>
          </label>
          <div className={row}><span className="w-16 text-ink-3">Ends</span><DatePicker label="End date" value={r.until} onChange={(until) => patch({ until })} />{!r.until && <span className="text-xs text-ink-3">Never, unless you pick a date</span>}</div>
          {ended ? <p role="alert" className="text-xs text-danger">Pick an end date after today.</p>
            : repeat && !badEvery && <p aria-live="polite" className="rounded-lg bg-sunken px-3 py-2 text-[13px] text-ink-2">{nextSentence(task, repeat)}</p>}
        </>
      )}
      <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={close}>Cancel</Button><Button size="sm" type="submit" variant="primary">Save</Button></div>
    </form>
  );
}

/** Small mark on rows and cards. */
export function RepeatMark({ task }: { task: Task }) {
  const r = cleanRepeat(task.recurrence);
  if (!r) return null;
  const text = describeRepeat(r);
  return <span title={text} className="inline-flex shrink-0 text-ink-3"><Repeat className="size-3.5" aria-hidden /><span className="sr-only">Repeats: {text}</span></span>;
}
