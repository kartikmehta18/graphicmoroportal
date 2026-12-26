"use client";
import { useId, useState } from "react";
import { Check, ExternalLink, Pencil } from "lucide-react";
import { DatePicker, PeoplePicker } from "@/components/pickers";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/controls";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { setFieldValue, toggleFieldItem } from "@/lib/data/fields";
import type { CustomField, FieldOption, FieldValue, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { exactDay, quote, webUrl } from "@/features/tasks/panel/helpers";
import { ConflictNote, useDraft } from "@/features/tasks/panel/use-draft";
import { hasOptions, idsOf, numberLabel, optionsOf, parseNumber, valueOf } from "./model";

const BOX = "h-7 w-full min-w-0 rounded-md bg-transparent px-1.5 text-[13px] text-ink-2 outline-none hover:bg-sunken focus:bg-surface focus:ring-2 focus:ring-brand/40";
const CHIP = "inline-flex min-h-7 max-w-full items-center gap-1 rounded-md px-1.5 text-[13px] text-ink-2 hover:bg-sunken";

export const OptionDot = ({ color }: { color: string }) => <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />;
export const OptionPill = ({ option }: { option: FieldOption }) => (
  <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md bg-sunken px-1.5 text-[13px] leading-6 text-ink-2"><OptionDot color={option.color} /><span className="truncate">{option.label}</span></span>
);

interface EditorProps { task: Task; field: CustomField; /** For list cells: no placeholders, one line. */ dense?: boolean }

/** The right control for a field. Every change is saved on its own. */
export function FieldEditor({ task, field: f, dense }: EditorProps) {
  const { wid, person } = useWorkspace();
  const value = valueOf(task, f);
  const save = (v: FieldValue, what: string) => attempt(setFieldValue(wid, task.id, f.id, v, v === null ? `cleared ${f.name}` : `set ${f.name} to ${what}`));
  const toggle = (id: string, name: string, on: boolean) => void attempt(toggleFieldItem(wid, task.id, f.id, id, on, `${on ? "added" : "removed"} ${name} ${on ? "to" : "from"} ${f.name}`));

  if (hasOptions(f.type)) return <OptionPicker task={task} field={f} dense={dense} onPick={(o) => void save(o?.id ?? null, o?.label ?? "")} onToggle={(o, on) => toggle(o.id, o.label, on)} />;
  if (f.type === "date") return <DatePicker label={f.name} compact={dense} value={value as string | null} onChange={(d) => { if (d !== value) void save(d, d ? exactDay(d) : ""); }} />;
  if (f.type === "person") {
    const ids = idsOf(task, f);
    return (
      <PeoplePicker label={f.name} value={ids} onToggle={(id, name) => toggle(id, name, !ids.includes(id))}>
        {ids.length === 1 && !dense ? <><Avatar person={person(ids[0])} size="xs" /><span className="truncate">{person(ids[0]).name}</span></> : undefined}
      </PeoplePicker>
    );
  }
  if (f.type === "checkbox") {
    const on = value === true;
    return (
      <span className="inline-flex h-7 items-center px-1.5">
        <button type="button" role="checkbox" aria-checked={on} aria-label={f.name} onClick={() => void save(on ? null : true, "yes")}
          className={cn("flex size-5 items-center justify-center rounded-md border-[1.5px] transition-colors", on ? "border-brand bg-brand text-on-brand" : "border-line-strong hover:border-brand")}>
          {on && <Check className="size-3.5" aria-hidden />}
        </button>
      </span>
    );
  }
  if (f.type === "url") return <LinkBox key={task.id} field={f} saved={(value as string | null) ?? ""} dense={dense} onSave={(v) => save(v, quote(v ?? ""))} />;
  if (f.type === "text") return <TextBox field={f} saved={(value as string | null) ?? ""} dense={dense} onSave={(v) => save(v, quote(v ?? ""))} />;
  return <NumberBox field={f} saved={value as number | null} dense={dense} onSave={(v) => save(v, v === null ? "" : numberLabel(f, v))} />;
}

function OptionPicker({ task, field: f, dense, onPick, onToggle }: EditorProps & { onPick: (o: FieldOption | null) => void; onToggle: (o: FieldOption, on: boolean) => void }) {
  const chosen = optionsOf(task, f);
  const multi = f.type === "multi";
  const shown = dense ? chosen.slice(0, 1) : chosen;
  return (
    <Menu label={f.name} className="w-56" trigger={(p) => (
      <button type="button" {...p} aria-label={`${f.name}: ${chosen.map((o) => o.label).join(", ") || "none"}`} title={chosen.map((o) => o.label).join(", ") || undefined} className={cn(CHIP, dense ? "min-w-7" : "flex-wrap py-0.5")}>
        {shown.map((o) => <OptionPill key={o.id} option={o} />)}
        {chosen.length > shown.length && <span className="shrink-0 text-xs text-ink-3">+{chosen.length - shown.length}</span>}
        {!chosen.length && <span className="text-ink-3">{dense ? "–" : "None"}</span>}
      </button>
    )}>
      {f.options.map((o) => {
        const on = chosen.includes(o);
        return <MenuItem key={o.id} keepOpen={multi} selected={on} before={<OptionDot color={o.color} />} onSelect={() => { if (multi) onToggle(o, !on); else if (!on) onPick(o); }}>{o.label}</MenuItem>;
      })}
      {!f.options.length && <p className="px-2.5 py-2 text-[13px] text-ink-3">This field has no choices yet.</p>}
      {chosen.length > 0 && <><MenuSeparator /><MenuItem onSelect={() => onPick(null)}>Clear</MenuItem></>}
    </Menu>
  );
}

const keys = (reset: () => void, dirty: boolean) => (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.nativeEvent.isComposing) return;
  if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
  if (e.key === "Escape" && dirty) { e.stopPropagation(); reset(); }
};
const Problem = ({ id, children }: { id: string; children: string }) => <p id={id} role="alert" className="px-1.5 pb-1 text-xs text-danger">{children}</p>;

function TextBox({ field: f, saved, dense, onSave }: { field: CustomField; saved: string; dense?: boolean; onSave: (v: string | null) => Promise<unknown> }) {
  const draft = useDraft(saved, (next) => { const v = next.trim(); return v === saved ? undefined : onSave(v || null); }, f.name);
  return (
    <>
      <input aria-label={f.name} placeholder={dense ? "–" : "None"} title={saved || undefined} maxLength={2000} value={draft.text} onChange={(e) => draft.change(e.target.value)} onBlur={draft.flush}
        onKeyDown={keys(draft.reset, draft.text !== saved)} className={cn(BOX, "text-ellipsis")} />
      <ConflictNote draft={draft} what={f.name} />
    </>
  );
}

function NumberBox({ field: f, saved, dense, onSave }: { field: CustomField; saved: number | null; dense?: boolean; onSave: (v: number | null) => Promise<unknown> }) {
  const id = useId();
  const [typing, setTyping] = useState(false);
  const [bad, setBad] = useState(false);
  const raw = saved === null ? "" : String(saved);
  const draft = useDraft(raw, (next) => {
    const v = next.trim() ? parseNumber(next) : null;
    if (next.trim() && v === null) { setBad(true); return false; }
    return v === saved ? undefined : onSave(v);
  }, f.name);
  const startTyping = (e: React.FocusEvent<HTMLInputElement>) => {
    const box = e.currentTarget;
    setTyping(true);
    // Swapping "₹1,200" for "1200" loses the selection that tabbing into the box made.
    queueMicrotask(() => { if (document.activeElement === box) box.select(); });
  };
  const plain = typing || bad || draft.text !== raw || saved === null;
  return (
    <>
      <input aria-label={f.name} inputMode="decimal" placeholder={dense ? "–" : "None"} maxLength={40} value={plain ? draft.text : numberLabel(f, saved)}
        aria-invalid={bad || undefined} aria-describedby={bad ? id : undefined} onFocus={startTyping}
        onChange={(e) => { setBad(false); draft.change(e.target.value); }} onBlur={() => { setTyping(false); draft.flush(); }}
        onKeyDown={keys(() => { setBad(false); draft.reset(); }, bad || draft.text !== raw)} className={cn(BOX, "tabular-nums", !dense && "max-w-44", bad && "ring-1 ring-danger")} />
      {bad && <Problem id={id}>Use digits only, such as 1250.50.</Problem>}
      <ConflictNote draft={draft} what={f.name} />
    </>
  );
}

function LinkBox({ field: f, saved, dense, onSave }: { field: CustomField; saved: string; dense?: boolean; onSave: (v: string | null) => Promise<unknown> }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [bad, setBad] = useState(false);
  const draft = useDraft(saved, (next) => {
    const url = webUrl(next);
    if (next.trim() && !url) { setBad(true); return false; }
    setOpen(false);
    return (url ?? "") === saved ? undefined : onSave(url);
  }, f.name);
  const url = webUrl(saved);
  if (url && !open && !bad && draft.text === saved) {
    return (
      <span className="flex h-7 min-w-0 items-center gap-0.5 pl-1.5">
        <a href={url} title={url} target="_blank" rel="noopener noreferrer" aria-label={`${f.name}: ${url}`} className="flex min-w-0 items-center gap-1 rounded text-[13px] font-medium text-brand-ink hover:underline">
          <ExternalLink className="size-3.5 shrink-0 text-ink-3" aria-hidden /><span className="truncate">{dense ? new URL(url).hostname.replace(/^www\./, "") : url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
        </a>
        <IconButton icon={Pencil} label={`Edit ${f.name}`} className="size-6 [&>svg]:size-3.5" onClick={() => setOpen(true)} />
      </span>
    );
  }
  return (
    <>
      <input aria-label={f.name} inputMode="url" autoFocus={open} placeholder={dense ? "–" : "Paste a web address"} maxLength={2000} value={draft.text}
        aria-invalid={bad || undefined} aria-describedby={bad ? id : undefined} onChange={(e) => { setBad(false); draft.change(e.target.value); }}
        onBlur={() => { if (draft.text === saved) setOpen(false); draft.flush(); }}
        onKeyDown={keys(() => { setBad(false); setOpen(false); draft.reset(); }, bad || open || draft.text !== saved)} className={cn(BOX, bad && "ring-1 ring-danger")} />
      {bad && <Problem id={id}>Enter a full web address, such as https://example.com.</Problem>}
      <ConflictNote draft={draft} what={f.name} />
    </>
  );
}
