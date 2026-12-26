"use client";
import { useState, type ReactNode } from "react";
import { ArrowDownUp, CalendarDays, CheckCircle2, ChevronDown, Flag, Rows3, Search, SlidersHorizontal, Tag, UserRound, X, type LucideIcon } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Menu, MenuItem } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { PRIORITIES } from "@/lib/constants";
import type { CustomField } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { DESC, FIELD } from "@/features/fields/model";
import { FieldFilter } from "@/features/fields/view-tools";
import { filterCount, NO_FILTERS, NONE, type DueFilter, type Filters, type GroupBy, type SortBy } from "./model";

interface Option { id: string; label: string; before?: ReactNode }
const CHIP = "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[13px] whitespace-nowrap";
const OFF = "border-line text-ink-2 hover:border-line-strong hover:text-ink";
const ON = "border-brand/40 bg-brand-soft text-brand-ink";

function Pick({ icon: Icon, name, options, value, onChange, multi, resting }: { icon: LucideIcon; name: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; multi?: boolean; /** Value that counts as "not set". */ resting?: string }) {
  const on = value.length > 0 && value[0] !== resting;
  const first = options.find((o) => o.id === value[0])?.label ?? value[0];
  const text = on || resting ? `${name}: ${value.length > 1 ? `${value.length} selected` : first}` : name;
  return (
    <Menu label={name} className="w-56" trigger={(p) => <button type="button" {...p} className={cn(CHIP, on ? ON : OFF)}><Icon className="size-3.5" aria-hidden />{text}<ChevronDown className="size-3 opacity-60" aria-hidden /></button>}>
      {options.map((o) => {
        const picked = value.includes(o.id);
        return <MenuItem key={o.id} before={o.before} keepOpen={multi} selected={picked} onSelect={() => onChange(multi ? (picked ? value.filter((v) => v !== o.id) : [...value, o.id]) : picked && !resting ? [] : [o.id])}>{o.label}</MenuItem>;
      })}
      {!options.length && <p className="px-2.5 py-2 text-[13px] text-ink-3">Nothing to choose yet.</p>}
    </Menu>
  );
}

const DUE: Option[] = [{ id: "overdue", label: "Overdue" }, { id: "today", label: "Due today" }, { id: "week", label: "Due in 7 days" }, { id: "none", label: "No due date" }];
const SORT: Option[] = [{ id: "manual", label: "Manual" }, { id: "due", label: "Due date" }, { id: "priority", label: "Priority" }, { id: "title", label: "Title" }, { id: "newest", label: "Newest first" }];
const GROUP: Option[] = [{ id: "status", label: "Status" }, { id: "assignee", label: "Assignee" }, { id: "priority", label: "Priority" }, { id: "due", label: "Due date" }];

const sortsFor = (f: CustomField): Option[] => (f.type === "number" || f.type === "money"
  ? [{ id: FIELD + f.id, label: `${f.name}, low to high` }, { id: FIELD + f.id + DESC, label: `${f.name}, high to low` }] : [{ id: FIELD + f.id, label: f.name }]);

/** `children` adds tools at the end of the row. */
export function FilterBar({ filters: f, onChange, tags, group, onGroup, fields, children }: { filters: Filters; onChange: (f: Filters) => void; tags: string[]; group?: GroupBy; onGroup: (g: GroupBy) => void; fields: CustomField[]; children?: ReactNode }) {
  const { members, uid } = useWorkspace();
  const [open, setOpen] = useState(false);
  const count = filterCount(f);
  const set = (patch: Partial<Filters>) => onChange({ ...f, ...patch });
  const people = [...members].sort((a, b) => Number(b.id === uid) - Number(a.id === uid));
  return (
    <div className="flex w-full flex-wrap items-center gap-1.5">
      <label className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-line px-2 focus-within:border-brand sm:max-w-52 sm:min-w-40">
        <Search className="size-3.5 shrink-0 text-ink-3" aria-hidden />
        <input value={f.text} onChange={(e) => set({ text: e.target.value })} aria-label="Filter by title or tag" placeholder="Filter by title or tag" className="w-full min-w-0 bg-transparent text-[13px] outline-none" />
      </label>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(CHIP, "roomy:hidden", count ? ON : OFF)}><SlidersHorizontal className="size-3.5" aria-hidden />Filters{count ? ` (${count})` : ""}</button>
      <div className={cn("flex-wrap items-center gap-1.5 roomy:contents", open ? "flex" : "hidden")}>
        <Pick icon={UserRound} name="Assignee" multi value={f.who} onChange={(who) => set({ who })} options={[...people.map((m) => ({ id: m.id, label: m.id === uid ? `${m.name} (me)` : m.name, before: <Avatar person={m} size="xs" /> })), { id: NONE, label: "Unassigned" }]} />
        <Pick icon={Flag} name="Priority" multi value={f.priority} onChange={(priority) => set({ priority })} options={[...PRIORITIES.map((p) => ({ id: p.id, label: p.label, before: <Flag className="size-3.5" style={{ color: p.color, fill: p.color }} aria-hidden /> })), { id: NONE, label: "No priority" }]} />
        <Pick icon={Tag} name="Tag" multi value={f.tags} onChange={(v) => set({ tags: v })} options={[...new Set([...tags, ...f.tags])].map((t) => ({ id: t, label: t }))} />
        <Pick icon={CalendarDays} name="Due" value={f.due ? [f.due] : []} onChange={(v) => set({ due: (v[0] as DueFilter) ?? null })} options={DUE} />
        <FieldFilter fields={fields} value={f.fields} onChange={(v) => set({ fields: v })} />
        <button type="button" aria-pressed={f.completed} onClick={() => set({ completed: !f.completed })} className={cn(CHIP, f.completed ? OFF : ON)}><CheckCircle2 className="size-3.5" aria-hidden />{f.completed ? "Completed shown" : "Completed hidden"}</button>
        {group && <Pick icon={Rows3} name="Group" resting="status" value={[group]} onChange={(v) => onGroup(v[0] as GroupBy)} options={[...GROUP, ...fields.filter((x) => x.type === "select").map((x) => ({ id: FIELD + x.id, label: x.name }))]} />}
        <Pick icon={ArrowDownUp} name="Sort" resting="manual" value={[f.sort]} onChange={(v) => set({ sort: v[0] as SortBy })} options={[...SORT, ...fields.flatMap(sortsFor)]} />
        {children}
      </div>
      {count > 0 && <button type="button" onClick={() => onChange({ ...NO_FILTERS, sort: f.sort })} className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[13px] font-medium text-brand-ink hover:bg-brand-soft"><X className="size-3.5" aria-hidden />Clear filters</button>}
    </div>
  );
}
