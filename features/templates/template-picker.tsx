"use client";
import { useState } from "react";
import { ChevronDown, ChevronRight, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Button, ErrorNote, IconButton, Spinner } from "@/components/ui/controls";
import { ConfirmDialog, Menu, MenuItem } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { addStarter, deleteTemplate, templatesCol } from "@/lib/data/templates";
import { useLiveQuery } from "@/lib/live";
import type { Template } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { dueLabel, readable, sizeOf, type TemplateContent } from "./model";
import { EditTemplateDialog } from "./save-template-dialog";
import { STARTERS } from "./starters";

type Item = TemplateContent & { id: string };
export function useTemplates(kind: Template["kind"]) {
  const { wid, uid } = useWorkspace();
  const { data, loading, error } = useLiveQuery<Template>(`templates/${wid}/${uid}`, () => templatesCol(wid));
  const saved = data.filter((t) => t.kind === kind && readable(t)).sort((a, b) => a.name.localeCompare(b.name));
  return { saved, starters: STARTERS.filter((s) => s.kind === kind && !data.some((t) => t.id === s.id)), loading, error };
}
/** A starter joins the workspace's own templates the first time it is used, so it can be renamed there. */
export const keepStarter = (wid: string, id: string) => {
  const s = STARTERS.find((x) => x.id === id);
  return s ? addStarter(wid, id, { name: s.name, description: s.description, kind: s.kind, tasks: s.tasks }) : Promise.resolve();
};

/** Browse, rename, delete and use templates. Put it inside a dialog. */
export function TemplatePicker({ kind, onPick }: { kind: Template["kind"]; onPick: (t: Item) => void }) {
  const { wid, uid, isAdmin } = useWorkspace();
  const { saved, starters, loading, error } = useTemplates(kind);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Template | null>(null);
  const [deleting, setDeleting] = useState<Template | null>(null);
  if (loading) return <Spinner label="Loading templates" />;
  if (error) return <ErrorNote>Templates could not be loaded. Close this and try again.</ErrorNote>;
  const row = (t: Item, own?: Template) => (
    <li key={t.id} className="py-2.5">
      <div className="flex items-start gap-2">
        <button type="button" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)} className="flex min-w-0 flex-1 items-start gap-1.5 rounded text-left">
          {open === t.id ? <ChevronDown className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden /> : <ChevronRight className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden />}
          <span className="min-w-0"><span className="block text-sm font-medium wrap-anywhere">{t.name}</span>{t.description && <span className="block text-[13px] text-ink-2 wrap-anywhere">{t.description}</span>}<span className="block text-xs text-ink-3">{sizeOf(t)}</span></span>
        </button>
        <Button size="sm" aria-label={`Use ${t.name}`} onClick={() => { if (!own) void attempt(keepStarter(wid, t.id)); onPick(t); }}>Use</Button>
        {own && (
          <Menu label={`Options for ${t.name}`} align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label={`Options for ${t.name}`} {...p} />}>
            <MenuItem icon={Pencil} onSelect={() => setEditing(own)}>Rename</MenuItem>
            {(own.createdBy === uid || isAdmin) && <MenuItem icon={Trash2} danger onSelect={() => setDeleting(own)}>Delete</MenuItem>}
          </Menu>
        )}
      </div>
      {open === t.id && <Outline tasks={t.tasks} />}
    </li>
  );
  return (
    <div className="space-y-4">
      <section>
        <h3 className="text-[13px] font-semibold">Your templates</h3>
        {saved.length ? <ul className="divide-y divide-line">{saved.map((t) => row(t, t))}</ul> : <p className="py-2 text-[13px] text-ink-3">{kind === "task" ? "None yet. Open a task and choose “Save as template” from its menu." : "None yet. Choose “Save as template” from a list’s menu in the sidebar."}</p>}
      </section>
      {starters.length > 0 && (
        <section>
          <h3 className="text-[13px] font-semibold">Ready-made</h3>
          <ul className="divide-y divide-line">{starters.map((t) => row(t))}</ul>
        </section>
      )}
      {editing && <EditTemplateDialog template={editing} onClose={() => setEditing(null)} />}
      {deleting && <ConfirmDialog title={`Delete ${deleting.name}?`} confirmLabel="Delete template" onClose={() => setDeleting(null)} onConfirm={() => deleteTemplate(wid, deleting.id)}>Tasks already made from it stay. Nobody can use the template any more.</ConfirmDialog>}
    </div>
  );
}
function Outline({ tasks }: { tasks: TemplateContent["tasks"] }) {
  const line = (title: string, due: number | null, key: number) => <li key={key} className="flex gap-3"><span className="min-w-0 flex-1 wrap-anywhere">{title}</span><span className="shrink-0 text-ink-3">{dueLabel(due)}</span></li>;
  return (
    <ul className="mt-2 ml-5.5 space-y-1 text-[13px] text-ink-2">
      {tasks.map((t, i) => (
        <li key={i}>
          <ul>{line(t.title, t.dueInDays, 0)}</ul>
          {t.subtasks.length > 0 && <ul aria-label={`Subtasks of ${t.title}`} className="ml-1 border-l border-line pl-3 text-ink-3">{t.subtasks.map((s, k) => line(s.title, s.dueInDays, k))}</ul>}
          {t.checklist.length > 0 && <p className="ml-1 border-l border-line pl-3 text-xs text-ink-3">Checklist: {t.checklist.join("; ")}</p>}
        </li>
      ))}
    </ul>
  );
}
