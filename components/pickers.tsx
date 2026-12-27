"use client";
import { useState, type ReactNode } from "react";
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, Flag, Search, UserPlus } from "lucide-react";
import { cn } from "@/lib/cn";
import { PRIORITIES, priorityOf } from "@/lib/constants";
import { dayLabel, fromDay, shiftDay, toDay, today } from "@/lib/dates";
import type { Day, Priority, Status } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { Avatar, AvatarStack } from "./ui/avatar";
import { IconButton } from "./ui/controls";
import { Menu, MenuItem, MenuSeparator, Popover, useClosePopover } from "./ui/overlay";

const CHIP = "inline-flex h-7 max-w-full items-center gap-1.5 rounded-md px-1.5 text-[13px] text-ink-2 hover:bg-sunken";

/** Ring = open, half = active, filled = done. Never colour alone. */
export function StatusDot({ status, className }: { status: Pick<Status, "color" | "kind">; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={cn("size-4 shrink-0", className)} style={{ color: status.color }} aria-hidden>
      <circle cx="8" cy="8" r="6" fill={status.kind === "done" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" />
      {status.kind === "active" && <path d="M8 4.5a3.5 3.5 0 0 1 0 7Z" fill="currentColor" />}
      {status.kind === "done" && <path d="m5.2 8.2 2 2 3.6-4" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
export function StatusPicker({ value, statuses, onChange, compact }: { value: Status; statuses: Status[]; onChange: (s: Status) => void; compact?: boolean }) {
  return (
    <Menu label="Status" wrapperClassName={compact ? "shrink-0" : undefined} trigger={(p) => (
      <button type="button" {...p} aria-label={`Status: ${value.name}`} title={value.name} className={cn(CHIP, compact && "w-7 shrink-0 justify-center px-0")}>
        <StatusDot status={value} />{!compact && <span className="truncate">{value.name}</span>}
      </button>
    )}>
      {statuses.map((s) => <MenuItem key={s.id} before={<StatusDot status={s} />} selected={s.id === value.id} onSelect={() => onChange(s)}>{s.name}</MenuItem>)}
    </Menu>
  );
}
export function PriorityPicker({ value, onChange, compact }: { value: Priority | null; onChange: (p: Priority | null) => void; compact?: boolean }) {
  const p = priorityOf(value);
  return (
    <Menu label="Priority" trigger={(t) => (
      <button type="button" {...t} aria-label={`Priority: ${p?.label ?? "none"}`} title={p?.label ?? "Set priority"} className={cn(CHIP, compact && "min-w-7 justify-center px-1", !p && "text-ink-3")}>
        <Flag className="size-3.5" style={p ? { color: p.color, fill: p.color } : undefined} aria-hidden />{!compact && (p?.label ?? "None")}
      </button>
    )}>
      {PRIORITIES.map((x) => <MenuItem key={x.id} before={<Flag className="size-3.5" style={{ color: x.color, fill: x.color }} aria-hidden />} selected={x.id === value} onSelect={() => onChange(x.id)}>{x.label}</MenuItem>)}
      <MenuSeparator /><MenuItem onSelect={() => onChange(null)}>No priority</MenuItem>
    </Menu>
  );
}
/** Multi-select of teammates. Stays open so several people can be picked. */
export function PeoplePicker({ value, onToggle, label = "Assignees", children }: { value: string[]; onToggle: (id: string, name: string) => void; label?: string; children?: ReactNode }) {
  const { members, person } = useWorkspace();
  return (
    <Popover label={label} className="w-64" trigger={(p) => (
      <button type="button" {...p} aria-label={`${label}: ${value.map((id) => person(id).name).join(", ") || "nobody"}`} className={CHIP}>
        {children ?? (value.length ? <AvatarStack people={value.map(person)} /> : <UserPlus className="size-4 text-ink-3" aria-hidden />)}
      </button>
    )}>
      <PeopleList people={members} value={value} onToggle={onToggle} />
    </Popover>
  );
}
function PeopleList({ people, value, onToggle }: { people: ReturnType<typeof useWorkspace>["members"]; value: string[]; onToggle: (id: string, name: string) => void }) {
  const [q, setQ] = useState("");
  const found = people.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <label className="flex items-center gap-2 border-b border-line px-2.5 pt-1 pb-2">
        <Search className="size-4 text-ink-3" aria-hidden />
        <input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a teammate" aria-label="Find a teammate" className="w-full bg-transparent text-sm outline-none" />
      </label>
      <div className="pt-1">
        {found.map((m) => <MenuItem key={m.id} keepOpen before={<Avatar person={m} />} selected={value.includes(m.id)} onSelect={() => onToggle(m.id, m.name)}>{m.name}</MenuItem>)}
        {!found.length && <p className="p-3 text-center text-sm text-ink-3">Nobody matches “{q}”.</p>}
      </div>
    </>
  );
}

export function DatePicker({ value, onChange, label = "Due date", overdue, compact }: { value: Day | null; onChange: (d: Day | null) => void; label?: string; overdue?: boolean; compact?: boolean }) {
  return (
    <Popover label={label} className="w-72 p-3" trigger={(p) => (
      <button type="button" {...p} aria-label={`${label}: ${value ? dayLabel(value) : "none"}${overdue ? ", overdue" : ""}`} className={cn(CHIP, "whitespace-nowrap", overdue && "font-medium text-danger!", !value && "text-ink-3")}>
        {(!value || !compact) && <CalendarDays className="size-3.5" aria-hidden />}{value ? dayLabel(value) : compact ? null : "None"}
      </button>
    )}>
      <MonthGrid value={value} onChange={onChange} />
    </Popover>
  );
}
function MonthGrid({ value, onChange }: { value: Day | null; onChange: (d: Day | null) => void }) {
  const close = useClosePopover();
  const [month, setMonth] = useState(() => startOfMonth(value ? fromDay(value) : new Date()));
  const days = eachDayOfInterval({ start: startOfWeek(month, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });
  const pick = (d: Day | null) => { close(); onChange(d); };
  const t = today();
  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-medium">{format(month, "MMMM yyyy")}</span>
        <span><IconButton icon={ChevronLeft} label="Previous month" onClick={() => setMonth(addMonths(month, -1))} /><IconButton icon={ChevronRight} label="Next month" onClick={() => setMonth(addMonths(month, 1))} /></span>
      </div>
      <div className="grid grid-cols-7 text-center">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span key={d} className="pb-1 text-xs text-ink-3">{d}</span>)}
        {days.map((date) => {
          const d = toDay(date);
          return (
            <button key={d} type="button" onClick={() => pick(d)} aria-label={format(date, "d MMMM yyyy")} aria-pressed={d === value}
              className={cn("mx-auto size-8 rounded-full text-[13px] hover:bg-sunken", !isSameMonth(date, month) && "text-ink-3", d === t && "font-bold text-brand-ink ring-1 ring-brand ring-inset", d === value && "bg-brand text-on-brand hover:bg-brand")}>
              {date.getDate()}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-1 border-t border-line pt-2 text-[13px]">
        <button type="button" className="rounded-md px-2 py-1 hover:bg-sunken" onClick={() => pick(t)}>Today</button>
        <button type="button" className="rounded-md px-2 py-1 hover:bg-sunken" onClick={() => pick(shiftDay(t, 1))}>Tomorrow</button>
        <button type="button" className="rounded-md px-2 py-1 hover:bg-sunken" onClick={() => pick(shiftDay(t, 7))}>In a week</button>
        {value && <button type="button" className="ml-auto rounded-md px-2 py-1 text-danger hover:bg-danger-soft" onClick={() => pick(null)}>Clear</button>}
      </div>
    </>
  );
}
