"use client";
import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronRight, GripVertical, Trash2 } from "lucide-react";
import { Field, IconButton, Input, Select, Switch, Textarea } from "@/components/ui/controls";
import { cn } from "@/lib/cn";
import type { FormQuestion } from "@/lib/types";
import { DESTINATIONS, destinationsFor, hasOptions, LIMITS, typeLabel, TYPES, type MapTo, type QuestionType } from "./model";

const GOES_TO: Record<MapTo, string> = { title: "fills the task title", dueDate: "sets the due date", priority: "sets the priority", body: "" };

export function QuestionRow({ q, all, error, open, onToggle, onChange, onRemove }: { q: FormQuestion; all: FormQuestion[]; error?: string; open: boolean; onToggle: () => void; onChange: (patch: Partial<FormQuestion>) => void; onRemove: () => void }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: q.id });
  const name = q.label.trim() || "New question";
  const Arrow = open ? ChevronDown : ChevronRight;
  const facts = [typeLabel(q.type), q.required ? "required" : "", GOES_TO[q.mapTo]].filter(Boolean).join(", ");
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("relative border-b border-line bg-surface last:border-0", isDragging && "z-10 shadow-pop")}>
      <div className="flex items-center gap-1 px-2 py-1.5">
        <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Move ${name}`} className="cursor-grab touch-none rounded p-1 text-ink-3 hover:text-ink"><GripVertical className="size-4" aria-hidden /></button>
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left">
          <span className="min-w-0 flex-1"><span className={cn("block truncate font-medium", !q.label.trim() && "text-ink-3")}>{name}</span><span className={cn("block truncate text-xs", error ? "text-danger" : "text-ink-3")}>{error ?? facts}</span></span>
          <Arrow className="size-4 shrink-0 text-ink-3" aria-hidden />
        </button>
        <IconButton icon={Trash2} label={`Remove ${name}`} onClick={onRemove} />
      </div>
      {open && <Editor q={q} all={all} error={error} onChange={onChange} />}
    </li>
  );
}

function Editor({ q, all, error, onChange }: { q: FormQuestion; all: FormQuestion[]; error?: string; onChange: (patch: Partial<FormQuestion>) => void }) {
  const [text, setText] = useState(q.options.join("\n"));
  const fixed = q.mapTo === "priority";
  const choiceError = error && q.label.trim() ? error : null;
  /** One question fills each of title, due date and priority. */
  const holder = (m: MapTo) => (m === "body" ? undefined : all.find((x) => x.id !== q.id && x.mapTo === m));
  const fits = destinationsFor(q.type);
  return (
    <div className="space-y-4 px-4 pt-1 pb-5 sm:pl-9">
      <Field label="Question" error={error && !q.label.trim() ? error : null}>{(p) => <Input {...p} autoFocus={!q.label} maxLength={LIMITS.label} value={q.label} onChange={(e) => onChange({ label: e.target.value })} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kind of answer">{(p) => <Select {...p} value={q.type} onChange={(e) => onChange({ type: e.target.value as QuestionType })}>{TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select>}</Field>
        <Field label="Where the answer goes" hint={fits.length < 2 ? "This kind of answer always goes into the description." : undefined}>
          {(p) => <Select {...p} value={q.mapTo} disabled={fits.length < 2} onChange={(e) => onChange({ mapTo: e.target.value as MapTo })}>
            {DESTINATIONS.filter((d) => fits.includes(d.id)).map((d) => { const by = holder(d.id); return <option key={d.id} value={d.id} disabled={!!by}>{d.label}{by ? ` (used by “${(by.label.trim() || "New question").slice(0, 30)}”)` : ""}</option>; })}
          </Select>}
        </Field>
      </div>
      {hasOptions(q.type) && (fixed ? <p className="text-[13px] text-ink-2">People pick Urgent, High, Normal or Low, so the task gets the right priority.</p> : (
        <Field label="Choices, one per line" error={choiceError}>{(p) => <Textarea {...p} rows={4} value={text} onChange={(e) => { setText(e.target.value); onChange({ options: e.target.value.split("\n") }); }} />}</Field>
      ))}
      <Field label="Help text (optional)" hint="Shown under the question.">{(p) => <Input {...p} maxLength={LIMITS.help} value={q.help} onChange={(e) => onChange({ help: e.target.value })} />}</Field>
      <div className="flex items-center gap-2 text-[13px] text-ink-2"><Switch checked={q.required} label="An answer is required" onChange={(required) => onChange({ required })} />{q.type === "checkbox" ? "The box has to be ticked" : "An answer is required"}</div>
    </div>
  );
}
