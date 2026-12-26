"use client";
import { useState } from "react";
import { Button } from "@/components/ui/controls";
import type { Task } from "@/lib/types";
import { Section } from "@/features/tasks/panel/parts";
import { FieldEditor } from "./field-editor";
import { FieldsDialog } from "./field-manager";
import { useFields } from "./model";

/** Custom fields of the task's space, inside the task panel. */
export function CustomFields({ task }: { task: Task }) {
  const { fields } = useFields(task.spaceId);
  const [editing, setEditing] = useState(false);
  return (
    <Section title="Custom fields" action={<Button size="sm" variant="ghost" onClick={() => setEditing(true)}>{fields.length ? "Edit fields" : "Add field"}</Button>}>
      {fields.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          {fields.map((f) => (
            <div key={f.id} className="grid min-h-9 grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-2 py-1">
              <dt className="py-1 text-[13px] leading-5 wrap-anywhere text-ink-3">{f.name}</dt>
              <dd className="min-w-0"><FieldEditor task={task} field={f} /></dd>
            </div>
          ))}
        </dl>
      )}
      {editing && <FieldsDialog spaceId={task.spaceId} onClose={() => setEditing(false)} />}
    </Section>
  );
}
