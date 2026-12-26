"use client";
import { useState } from "react";
import { Button, ErrorNote, Field, Input, Textarea } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { toast } from "@/components/ui/toast";
import { createTemplate, updateTemplate } from "@/lib/data/templates";
import type { Task, Template } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { MAX_TASKS, sizeOf, toTemplate } from "./model";

/** Name and description of a template that exists, or of one about to be saved. */
function Details({ title, name: startName, description: startDescription = "", note, submitLabel, onSubmit, onClose }: {
  title: string; name: string; description?: string; note?: string; submitLabel: string; onSubmit: (v: { name: string; description: string }) => Promise<unknown>; onClose: () => void;
}) {
  const [name, setName] = useState(startName);
  const [description, setDescription] = useState(startDescription);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try { await onSubmit({ name: name.trim(), description: description.trim() }); onClose(); } catch (e) { console.error(e); setError(true); setBusy(false); }
  };
  return (
    <Dialog title={title} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {error && <ErrorNote>The template did not save. Check your connection and try again.</ErrorNote>}
        <Field label="Template name">{(p) => <Input {...p} data-autofocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="When to use it (optional)">{(p) => <Textarea {...p} className="min-h-16!" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
        {note && <p className="text-[13px] text-ink-3">{note}</p>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={!name.trim()}>{submitLabel}</Button></div>
      </form>
    </Dialog>
  );
}
export const EditTemplateDialog = ({ template, onClose }: { template: Template; onClose: () => void }) => {
  const { wid } = useWorkspace();
  return <Details title="Rename template" name={template.name} description={template.description} submitLabel="Save" onClose={onClose} onSubmit={(v) => updateTemplate(wid, template.id, v)} />;
};
export function SaveTemplateDialog({ kind, name, tasks, onClose }: { kind: Template["kind"]; name: string; tasks: Task[]; onClose: () => void }) {
  const { wid, tasks: all } = useWorkspace();
  const content = toTemplate(tasks, (id) => all.filter((t) => t.parentId === id));
  if (!content.length) return <Dialog title="Save as template" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}><p className="text-sm text-ink-2">This list has no tasks yet. Add some, then save it as a template.</p></Dialog>;
  const note = `Saves ${sizeOf({ kind, tasks: content }).toLowerCase()}. Due dates become days after you use the template. People, statuses and comments are left out.${tasks.length > MAX_TASKS ? ` Only the first ${MAX_TASKS} tasks fit.` : ""}`;
  return <Details title="Save as template" name={name.slice(0, 80)} note={note} submitLabel="Save template" onClose={onClose}
    onSubmit={(v) => createTemplate(wid, { ...v, kind, tasks: content }).then(() => toast(kind === "task" ? "Template saved. Use it from New task." : "Template saved. Use it when you make a new list."))} />;
}
