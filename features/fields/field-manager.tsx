"use client";
import { useState } from "react";
import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, ListPlus, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { ColorSwatches } from "@/components/shell/name-dialog";
import { Button, EmptyState, ErrorNote, Field, IconButton, Input, Select, Spinner } from "@/components/ui/controls";
import { ConfirmDialog, Dialog, Popover } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { COLORS } from "@/lib/constants";
import { shortId } from "@/lib/data/core";
import { createField, orderFields, removeField, updateField } from "@/lib/data/fields";
import type { CustomField, FieldOption, FieldType } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { announce, INSTRUCTIONS, useDragSensors } from "@/features/tasks/views/dnd";
import { planOrder } from "@/features/tasks/views/model";
import { OptionDot } from "./field-editor";
import { hasOptions, TYPES, typeOf, useCanEditField, useFields } from "./model";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const GRIP = "tap cursor-grab touch-none rounded p-0.5 text-ink-3 hover:text-ink";

/** Fields of one space, or of the whole workspace when `spaceId` is null. Swaps to a form for adding and editing. */
export function FieldManager({ spaceId }: { spaceId: string | null }) {
  const { wid } = useWorkspace();
  const { fields, loading } = useFields(spaceId ?? undefined);
  const canEdit = useCanEditField();
  const sensors = useDragSensors();
  const [form, setForm] = useState<string | null>(null);
  const [returned, setReturned] = useState(false);
  const [deleting, setDeleting] = useState<CustomField | null>(null);
  const editing = fields.find((f) => f.id === form);
  if (form && (form === "new" || editing)) return <FieldForm key={form} field={editing} spaceId={spaceId} onClose={() => { setForm(null); setReturned(true); }} />;
  if (loading) return <Spinner label="Loading fields" />;

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const to = fields.findIndex((f) => f.id === over.id);
    const plan = planOrder(fields.filter((f) => f.id !== active.id), to, String(active.id));
    if (plan.length) void attempt(orderFields(wid, plan));
  };
  const nameOf = (id: string) => fields.find((f) => f.id === id)?.name ?? "field";
  return (
    <div className="space-y-3">
      {!fields.every(canEdit) && <p className="text-[13px] text-ink-2">You can fill in every field. Only the person who made a field, or an admin, can change it.</p>}
      {fields.length ? (
        <DndContext id="fields" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ announcements: announce(nameOf, nameOf), screenReaderInstructions: INSTRUCTIONS }}>
          <SortableContext items={fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
            <ul aria-label="Custom fields" className="border-b border-line">{fields.map((f) => <FieldRow key={f.id} field={f} editable={canEdit(f)} onEdit={() => setForm(f.id)} onDelete={() => setDeleting(f)} />)}</ul>
          </SortableContext>
        </DndContext>
      ) : <EmptyState icon={ListPlus} title="No custom fields yet">Add one to record what your tasks are missing, such as a client, a budget or a shoot date.</EmptyState>}
      <Button size="sm" variant={fields.length ? "ghost" : "primary"} icon={Plus} autoFocus={returned} onClick={() => setForm("new")} className={fields.length ? undefined : "mx-auto flex!"}>Add field</Button>
      {deleting && <DeleteField field={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}

function FieldRow({ field: f, editable, onEdit, onDelete }: { field: CustomField; editable: boolean; onEdit: () => void; onDelete: () => void }) {
  const { spaces, person } = useWorkspace();
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition } = useSortable({ id: f.id, disabled: { draggable: !editable } });
  const { icon: Icon, label } = typeOf(f.type);
  const where = f.spaceId ? (spaces.find((s) => s.id === f.spaceId)?.name ?? "a deleted space") : "all spaces";
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className="flex min-h-12 items-center gap-2 border-t border-line bg-surface py-1.5">
      {editable
        ? <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Move ${f.name}`} className={GRIP}><GripVertical className="size-4" aria-hidden /></button>
        : <span className="p-0.5"><Lock className="size-4 text-ink-3" aria-hidden /></span>}
      <Icon className="size-4 shrink-0 text-ink-3" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{f.name}</p>
        <p className="text-xs text-ink-3">{[label + (f.type === "money" ? ` (${f.currency})` : ""), hasOptions(f.type) && plural(f.options.length, "choice"), `In ${where}`, !editable && `Made by ${person(f.createdBy).name}`].filter(Boolean).join(" · ")}</p>
      </div>
      {editable && <><IconButton icon={Pencil} label={`Edit ${f.name}`} onClick={onEdit} /><IconButton icon={Trash2} label={`Delete ${f.name}`} onClick={onDelete} /></>}
    </li>
  );
}

function DeleteField({ field: f, onClose }: { field: CustomField; onClose: () => void }) {
  const { wid, tasks } = useWorkspace();
  const used = tasks.filter((t) => t.custom?.[f.id] !== undefined).length;
  return (
    <ConfirmDialog title={`Delete “${f.name}”?`} confirmLabel="Delete field" onClose={onClose}
      onConfirm={async () => { try { await removeField(wid, f.id); } catch (e) { console.error(e); throw new Error("The field was not deleted. Check your connection and try again."); } toast(`Deleted ${f.name}`); }}>
      {used ? `${plural(used, "task")} ${used === 1 ? "has" : "have"} something filled in here. It disappears for everyone, and this can’t be undone.` : "It disappears for everyone, and this can’t be undone. No task has it filled in."}
    </ConfirmDialog>
  );
}

const COMMON = ["USD", "EUR", "GBP", "INR", "AUD", "CAD", "AED", "SGD", "JPY"];
const currencies = () => { try { return [...new Set([...COMMON, ...Intl.supportedValuesOf("currency")])]; } catch { return COMMON; } };
const currencyName = (code: string) => { try { return `${code} · ${new Intl.DisplayNames(undefined, { type: "currency" }).of(code)}`; } catch { return code; } };

function FieldForm({ field, spaceId, onClose }: { field?: CustomField; spaceId: string | null; onClose: () => void }) {
  const { wid, spaces, tasks, workspace } = useWorkspace();
  const { fields: siblings } = useFields();
  const [name, setName] = useState(field?.name ?? "");
  const [type, setType] = useState<FieldType>(field?.type ?? "text");
  const [options, setOptions] = useState<FieldOption[]>(field?.options ?? ["", ""].map((label, i) => ({ id: shortId(), label, color: COLORS[i] })));
  const [currency, setCurrency] = useState(field?.currency ?? siblings.findLast((f) => f.type === "money")?.currency ?? (/Kolkata|Calcutta/.test(workspace.timezone) ? "INR" : "USD"));
  const [scope, setScope] = useState(field ? (field.spaceId ?? "") : (spaceId ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const lost = (field?.options ?? []).filter((o) => !options.some((x) => x.id === o.id))
    .map((o) => ({ o, n: tasks.filter((t) => { const v = t.custom?.[field!.id]; return Array.isArray(v) ? v.includes(o.id) : v === o.id; }).length })).filter((x) => x.n);
  const outside = field && scope && scope !== field.spaceId ? tasks.filter((t) => t.spaceId !== scope && t.custom?.[field.id] !== undefined).length : 0;

  const save = async () => {
    const title = name.replace(/\s+/g, " ").trim();
    const picks = hasOptions(type) ? options.map((o) => ({ ...o, label: o.label.trim() })).filter((o) => o.label || field?.options.some((x) => x.id === o.id)) : [];
    if (!title) return setError("Give the field a name.");
    if (siblings.some((f) => f.id !== field?.id && (!scope || !f.spaceId || f.spaceId === scope) && f.name.toLowerCase() === title.toLowerCase())) return setError(`There is already a field called “${title}”. Pick another name.`);
    if (hasOptions(type) && !picks.length) return setError("Add at least one choice.");
    if (picks.some((o) => !o.label)) return setError("Give every choice a name, or delete the empty ones.");
    if (new Set(picks.map((o) => o.label.toLowerCase())).size < picks.length) return setError("Two choices have the same name. Rename one of them.");
    const input = { name: title, options: picks, currency: type === "money" ? currency : "", spaceId: scope || null };
    setBusy(true);
    const ok = await attempt((field ? updateField(wid, field.id, input) : createField(wid, { ...input, type })).then(() => true));
    setBusy(false);
    if (ok) { if (field) toast("Field saved"); onClose(); }
  };
  return (
    <form className="space-y-4" noValidate aria-label={field ? `Edit ${field.name}` : "New field"} onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Field label="Name">{(p) => <Input {...p} autoFocus maxLength={60} placeholder="Client" value={name} onChange={(e) => { setName(e.target.value); setError(null); }} />}</Field>
      <Field label="Type" hint={field && "The type stays the same once a field exists."}>
        {(p) => <Select {...p} value={type} disabled={!!field} onChange={(e) => setType(e.target.value as FieldType)}>{TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select>}
      </Field>
      {type === "money" && <Field label="Currency" hint={field && currency !== field.currency && "Amounts already filled in keep their number. They are not converted."}>
        {(p) => <Select {...p} value={currency} onChange={(e) => setCurrency(e.target.value)}>{[...new Set([currency, ...currencies()])].map((c) => <option key={c} value={c}>{currencyName(c)}</option>)}</Select>}
      </Field>}
      {hasOptions(type) && <OptionsEditor options={options} onChange={(o) => { setOptions(o); setError(null); }} />}
      {lost.length > 0 && <p role="status" className="rounded-lg bg-sun-soft px-3 py-2 text-[13px] text-sun-ink">Saving clears {lost.map(({ o, n }) => `“${o.label}” from ${plural(n, "task")}`).join(", ")}.</p>}
      <Field label="Where it shows" hint={outside > 0 ? `${plural(outside, "task")} in other spaces will stop showing this field.` : undefined}>
        {(p) => (
          <Select {...p} value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">Every space</option>
            {spaces.map((s) => <option key={s.id} value={s.id}>Only {s.name}</option>)}
            {scope && !spaces.some((s) => s.id === scope) && <option value={scope}>A deleted space</option>}
          </Select>
        )}
      </Field>
      <div className="flex justify-end gap-2"><Button onClick={onClose}>Back</Button><Button type="submit" variant="primary" busy={busy}>{field ? "Save field" : "Add field"}</Button></div>
    </form>
  );
}

function OptionsEditor({ options, onChange }: { options: FieldOption[]; onChange: (o: FieldOption[]) => void }) {
  const sensors = useDragSensors();
  const nameOf = (id: string) => options.find((o) => o.id === id)?.label || "new choice";
  const [fresh, setFresh] = useState<string | null>(null);
  const add = () => { const id = shortId(); setFresh(id); onChange([...options, { id, label: "", color: COLORS[options.length % COLORS.length] }]); };
  const onDragEnd = ({ active, over }: DragEndEvent) => { if (over) onChange(arrayMove(options, options.findIndex((o) => o.id === active.id), options.findIndex((o) => o.id === over.id))); };
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-[13px] font-medium text-ink-2">Choices</legend>
      <DndContext id="field-options" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ announcements: announce(nameOf, nameOf), screenReaderInstructions: INSTRUCTIONS }}>
        <SortableContext items={options.map((o) => o.id)} strategy={verticalListSortingStrategy}>
          <ul>{options.map((o) => <OptionRow key={o.id} option={o} focus={o.id === fresh} onChange={(p) => onChange(options.map((x) => (x.id === o.id ? { ...x, ...p } : x)))} onDelete={() => onChange(options.filter((x) => x.id !== o.id))} onEnter={add} />)}</ul>
        </SortableContext>
      </DndContext>
      {options.length < 50 && <Button size="sm" variant="ghost" icon={Plus} onClick={add}>Add choice</Button>}
    </fieldset>
  );
}
function OptionRow({ option: o, focus, onChange, onDelete, onEnter }: { option: FieldOption; focus: boolean; onChange: (p: Partial<FieldOption>) => void; onDelete: () => void; onEnter: () => void }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition } = useSortable({ id: o.id });
  const name = o.label || "new choice";
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className="flex items-center gap-1 bg-surface py-1">
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Move ${name}`} className={GRIP}><GripVertical className="size-4" aria-hidden /></button>
      <Popover label={`Color of ${name}`} className="w-56 p-3" trigger={(p) => <button type="button" {...p} aria-label={`Color of ${name}`} className="flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-sunken"><OptionDot color={o.color} /></button>}>
        <ColorSwatches value={o.color} onChange={(color) => onChange({ color })} />
      </Popover>
      <Input value={o.label} maxLength={60} aria-label="Choice name" autoFocus={focus} placeholder="Choice name" onChange={(e) => onChange({ label: e.target.value })} className="min-w-0 flex-1"
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter(); } }} />
      <IconButton icon={Trash2} label={`Delete ${name}`} onClick={onDelete} />
    </li>
  );
}

export function FieldsDialog({ spaceId, onClose }: { spaceId: string; onClose: () => void }) {
  const { spaces } = useWorkspace();
  return (
    <Dialog title={`Custom fields in ${spaces.find((s) => s.id === spaceId)?.name ?? "this space"}`} width="max-w-lg" onClose={onClose}>
      <FieldManager spaceId={spaceId} />
    </Dialog>
  );
}

export function FieldsTab() {
  return (
    <section>
      <h2 className="font-display text-base font-semibold">Custom fields</h2>
      <p className="mt-0.5 mb-4 max-w-prose text-[13px] text-ink-3">Extra details for tasks. Fields show in the task panel, as columns in the list view and in exports.</p>
      <FieldManager spaceId={null} />
    </section>
  );
}
