"use client";
import { useState } from "react";
import { Tabs } from "@/components/ui/controls";
import { Markdown } from "@/components/ui/markdown";
import { attempt } from "@/components/ui/toast";
import { updateTask } from "@/lib/data/tasks";
import type { Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { toggleLine } from "./helpers";
import { GrowingText, Section } from "./parts";
import { ConflictNote, useDraft } from "./use-draft";

export function Description({ task }: { task: Task }) {
  const { wid } = useWorkspace();
  const [mode, setMode] = useState<"edit" | "preview">("preview");
  const save = (description: string, activity?: string) => attempt(updateTask(wid, task.id, { description }, activity));
  const draft = useDraft(task.description, (next) => save(next, next.trim() ? "updated the description" : "cleared the description"), "the description");
  const editing = mode === "edit";
  return (
    <Section title="Description" note={editing ? "Saves when you leave the box" : undefined}
      action={(editing || task.description) && <Tabs label="Description view" value={mode} onChange={setMode} items={[{ id: "edit", label: "Edit" }, { id: "preview", label: "Preview" }]} />}>
      {editing ? (
        <GrowingText autoFocus aria-label="Description" placeholder={"What is this about, and when is it finished?\nMarkdown works: **bold**, - lists, - [ ] checkboxes."} value={draft.text}
          onChange={(e) => draft.change(e.target.value)} onBlur={draft.flush}
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); draft.flush(); setMode("preview"); } }}
          className="mt-1.5 min-h-32 rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm leading-relaxed outline-none focus:border-brand focus:ring-2 focus:ring-brand/25" />
      ) : draft.text.trim() ? (
        <Markdown text={draft.text} className="mt-1 text-sm" onToggle={draft.conflict ? undefined : (line) => void save(toggleLine(task.description, line))} />
      ) : (
        <button type="button" onClick={() => setMode("edit")} className="mt-1 w-full rounded-lg border border-dashed border-line-strong px-3 py-3 text-left text-sm text-ink-3 hover:bg-sunken hover:text-ink">Add a description</button>
      )}
      <ConflictNote draft={draft} what="the description" />
    </Section>
  );
}
