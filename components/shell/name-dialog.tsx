"use client";
import { useState } from "react";
import { Button, ErrorNote, Field, Input } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { COLORS } from "@/lib/constants";

export function ColorSwatches({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Color" className="flex flex-wrap gap-2">
      {COLORS.map((c, i) => <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={`Color ${i + 1}`} onClick={() => onChange(c)} className={cn("size-7 rounded-full", c === value && "ring-2 ring-ink ring-offset-2 ring-offset-surface")} style={{ background: c }} />)}
    </div>
  );
}
/** One-field dialog for creating or renaming something. */
export function NameDialog({ title, label = "Name", initial = "", initialColor, submitLabel, onSubmit, onClose }: {
  title: string; label?: string; initial?: string; initialColor?: string; submitLabel: string; onSubmit: (name: string, color: string) => Promise<unknown>; onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const [color, setColor] = useState(initialColor ?? COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try { await onSubmit(name.trim(), color); onClose(); } catch (e) { console.error(e); setError(true); setBusy(false); }
  };
  return (
    <Dialog title={title} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {error && <ErrorNote>That did not save. Check your connection and try again.</ErrorNote>}
        <Field label={label}>{(p) => <Input {...p} data-autofocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        {initialColor && <ColorSwatches value={color} onChange={setColor} />}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={!name.trim()}>{submitLabel}</Button></div>
      </form>
    </Dialog>
  );
}
