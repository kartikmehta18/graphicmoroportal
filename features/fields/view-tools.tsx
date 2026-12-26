"use client";
import { useState, type CSSProperties } from "react";
import { ChevronDown, Columns3Cog, Download, ListFilter, Settings2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/controls";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { priorityOf } from "@/lib/constants";
import { minutesLabel, toDay } from "@/lib/dates";
import type { CustomField, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { safeName, saveFile } from "@/features/docs/files";
import { toCsv } from "@/features/time/csv";
import { useStored, writeStored } from "@/features/updates/helpers";
import { FieldEditor, OptionDot, OptionPill } from "./field-editor";
import { FieldsDialog } from "./field-manager";
import { canFilter, idsOf, NONE, optionsOf, typeOf, valueOf, valueText } from "./model";

const CHIP = "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[13px] whitespace-nowrap";
const OFF = "border-line text-ink-2 hover:border-line-strong hover:text-ink";
const ON = "border-brand/40 bg-brand-soft text-brand-ink";
export const MAX_ON_CARD = 2;

/** Fields picked to show in one list or space, remembered in this browser. */
export function useShownFields(place: string, view: "list" | "board", fields: CustomField[]) {
  const key = `gm-${view}-fields/${place}`;
  const raw = useStored(key);
  const ids = raw ? raw.split(",") : [];
  // Fields that were deleted, or belong to another space, are passed over.
  const shown = fields.filter((f) => ids.includes(f.id)).slice(0, view === "board" ? MAX_ON_CARD : undefined);
  return { shown, toggle: (id: string) => { const now = shown.map((f) => f.id); const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id]; writeStored(key, next.length ? next.join(",") : null); } };
}

export function ShownFieldsPicker({ view, spaceId, fields, shown, onToggle }: { view: "list" | "board"; spaceId: string; fields: CustomField[]; shown: CustomField[]; onToggle: (id: string) => void }) {
  const [editing, setEditing] = useState(false);
  const name = view === "list" ? "Columns" : "Card fields";
  const full = view === "board" && shown.length >= MAX_ON_CARD;
  return (
    <>
      <Menu label={name} className="w-60" trigger={(p) => <button type="button" {...p} className={cn(CHIP, shown.length ? ON : OFF)}><Columns3Cog className="size-3.5" aria-hidden />{name}{shown.length ? `: ${shown.length}` : ""}<ChevronDown className="size-3 opacity-60" aria-hidden /></button>}>
        {view === "board" && fields.length > 0 && <MenuLabel>Show up to two on each card</MenuLabel>}
        {fields.map((f) => { const on = shown.includes(f); return <MenuItem key={f.id} keepOpen icon={typeOf(f.type).icon} selected={on} disabled={!on && full} onSelect={() => onToggle(f.id)}>{f.name}</MenuItem>; })}
        {!fields.length && <p className="px-2.5 py-2 text-[13px] text-ink-3">Add a custom field to show it here.</p>}
        <MenuSeparator />
        <MenuItem icon={Settings2} onSelect={() => setEditing(true)}>{fields.length ? "Edit fields" : "Add a field"}</MenuItem>
      </Menu>
      {editing && <FieldsDialog spaceId={spaceId} onClose={() => setEditing(false)} />}
    </>
  );
}

/** One menu for every field that can be filtered: choices, people and checkboxes. */
export function FieldFilter({ fields, value, onChange }: { fields: CustomField[]; value: Record<string, string[]>; onChange: (v: Record<string, string[]>) => void }) {
  const { members } = useWorkspace();
  const usable = fields.filter(canFilter);
  if (!usable.length) return null;
  const count = usable.reduce((n, f) => n + (value[f.id]?.length ?? 0), 0);
  const items = (f: CustomField) => [
    ...(f.type === "checkbox" ? [{ id: "yes", label: "Ticked", before: undefined }]
      : f.type === "person" ? members.map((m) => ({ id: m.id, label: m.name, before: <Avatar person={m} size="xs" /> }))
      : f.options.map((o) => ({ id: o.id, label: o.label, before: <OptionDot color={o.color} /> }))),
    { id: NONE, label: f.type === "checkbox" ? "Not ticked" : "Empty", before: undefined },
  ];
  return (
    <Menu label="Fields" className="w-60" trigger={(p) => <button type="button" {...p} className={cn(CHIP, count ? ON : OFF)}><ListFilter className="size-3.5" aria-hidden />Fields{count ? `: ${count} selected` : ""}<ChevronDown className="size-3 opacity-60" aria-hidden /></button>}>
      {usable.map((f) => (
        <div key={f.id} role="group" aria-label={f.name}>
          <MenuLabel>{f.name}</MenuLabel>
          {items(f).map((o) => {
            const picked = value[f.id] ?? [];
            const on = picked.includes(o.id);
            return <MenuItem key={o.id} keepOpen before={o.before} selected={on} onSelect={() => onChange({ ...value, [f.id]: on ? picked.filter((x) => x !== o.id) : [...picked, o.id] })}>{o.label}</MenuItem>;
          })}
        </div>
      ))}
    </Menu>
  );
}

/* ---------- List view columns ---------- */
const CELL = "sm:w-32 sm:shrink-0";
/** Keeps the title readable: past this width the list scrolls sideways. */
export const listWidth = (n: number) => (n ? ({ "--list-w": `${35 + n * 8}rem` } as CSSProperties) : undefined);
export const FieldHeads = ({ fields }: { fields: CustomField[] }) => fields.map((f) => <span key={f.id} title={f.name} className={cn(CELL, "truncate pr-2 pl-1.5")}>{f.name}</span>);
/** On phones a row shows only the fields that are filled in, each with its name. */
export const FieldCells = ({ task, fields }: { task: Task; fields: CustomField[] }) => fields.map((f) => (
  <div key={f.id} className={cn(CELL, "min-w-0 max-sm:flex max-sm:w-full max-sm:items-center max-sm:gap-1", valueOf(task, f) === null && "max-sm:hidden")}>
    <span aria-hidden className="w-24 shrink-0 truncate pl-1.5 text-xs text-ink-3 sm:hidden">{f.name}</span>
    <div className="min-w-0 max-sm:flex-1 sm:pr-2"><FieldEditor dense task={task} field={f} /></div>
  </div>
));

/** Read-only lines on a board card. */
export function CardFields({ task, fields }: { task: Task; fields: CustomField[] }) {
  const { person } = useWorkspace();
  const filled = fields.filter((f) => valueOf(task, f) !== null);
  if (!filled.length) return null;
  return (
    <dl className="mt-1.5 space-y-0.5 text-xs">
      {filled.map((f) => (
        <div key={f.id} className="flex min-w-0 items-center gap-1.5">
          <dt className="max-w-[45%] shrink-0 truncate text-ink-3">{f.name}</dt>
          <dd className="min-w-0 truncate text-ink-2">{f.type === "select" ? <OptionPill option={optionsOf(task, f)[0]} /> : f.type === "person" && idsOf(task, f).length > 1 ? `${person(idsOf(task, f)[0]).name} +${idsOf(task, f).length - 1}` : valueText(task, f, person)}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ---------- Export ---------- */
/** Exports the tasks on screen, in the same order, each followed by its subtasks. */
export function ExportButton({ name, rows, subsOf, fields }: { name: string; rows: Task[]; subsOf: (id: string) => Task[]; fields: CustomField[] }) {
  const { lists, person, statusOf } = useWorkspace();
  const run = () => {
    const line = (t: Task, parent = "") => [
      t.title, parent, lists.find((l) => l.id === t.listId)?.name ?? "", statusOf(t).name, priorityOf(t.priority)?.label ?? "",
      t.assigneeIds.map((id) => person(id).name).join(", "), t.startDate ?? "", t.dueDate ?? "", t.tags.join(", "),
      t.estimateMinutes ? minutesLabel(t.estimateMinutes) : "", t.completedAt ? toDay(t.completedAt) : "",
      // Amounts stay numbers, so a spreadsheet can add them up; the currency is in the heading.
      ...fields.map((f) => { const v = valueOf(t, f); return typeof v === "number" ? v : f.type === "checkbox" ? (v ? "Yes" : "No") : valueText(t, f, person); }),
    ];
    const head = ["Task", "Parent task", "List", "Status", "Priority", "Assignees", "Start date", "Due date", "Tags", "Estimate", "Completed", ...fields.map((f) => (f.type === "money" ? `${f.name} (${f.currency})` : f.name))];
    saveFile(`${safeName(name)}.csv`, toCsv([head, ...rows.flatMap((t) => [line(t), ...subsOf(t.id).map((s) => line(s, t.title))])]), "text/csv;charset=utf-8");
  };
  return <Button size="sm" variant="ghost" icon={Download} disabled={!rows.length} onClick={run} title="Export these tasks as a CSV file" className="h-7! px-2!">Export</Button>;
}
