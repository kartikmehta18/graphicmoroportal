"use client";
import { useState } from "react";
import { DatePicker } from "@/components/pickers";
import { Button, ErrorNote, Field, Input, Select } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { addTemplateTasks } from "@/lib/data/templates";
import { createList } from "@/lib/data/spaces";
import { today } from "@/lib/dates";
import { firstStatus } from "@/lib/recurrence";
import type { Day } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { sizeOf } from "./model";
import { keepStarter, TemplatePicker, useTemplates } from "./template-picker";

/** Makes a list, empty or filled from a template. */
export function NewListDialog({ spaceId, folderId, onCreated, onClose }: { spaceId: string; folderId: string | null; onCreated: (listId: string) => void; onClose: () => void }) {
  const { wid, statusesOf } = useWorkspace();
  const { saved, starters } = useTemplates("list");
  const [name, setName] = useState("");
  const [from, setFrom] = useState("");
  const [start, setStart] = useState<Day>(today);
  const [browsing, setBrowsing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picked = [...saved, ...starters].find((t) => t.id === from);
  const label = name.trim() || picked?.name || "";
  const save = async () => {
    if (!label) return;
    setBusy(true);
    setError(null);
    let id = made;
    try {
      id ??= await createList(wid, { spaceId, folderId, name: label });
      setMade(id);
      if (picked) {
        if (!saved.some((t) => t.id === picked.id)) await keepStarter(wid, picked.id);
        await addTemplateTasks(wid, { listId: id, spaceId, statusId: firstStatus(statusesOf(spaceId)).id }, picked.tasks, start);
      }
      onCreated(id);
      onClose();
    } catch (e) {
      console.error(e);
      setError(id ? "The list is there, but its tasks were not all added. Try again to add them." : "That did not save. Check your connection and try again.");
      setBusy(false);
    }
  };
  if (browsing) {
    return (
      <Dialog title="List templates" width="max-w-xl" onClose={() => setBrowsing(false)} footer={<Button onClick={() => setBrowsing(false)}>Back</Button>}>
        <TemplatePicker kind="list" onPick={(t) => { setFrom(t.id); setBrowsing(false); }} />
      </Dialog>
    );
  }
  return (
    <Dialog title="New list" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field label="Name">{(p) => <Input {...p} data-autofocus maxLength={80} value={name} placeholder={picked?.name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Start with" hint={picked ? `Adds ${sizeOf(picked)}.` : undefined}>{(p) => (
          <Select {...p} value={picked ? from : ""} onChange={(e) => setFrom(e.target.value)}>
            <option value="">An empty list</option>
            {saved.length > 0 && <optgroup label="Your templates">{saved.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
            {starters.length > 0 && <optgroup label="Ready-made">{starters.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
          </Select>
        )}</Field>
        {picked && <div className="flex items-center gap-2 text-[13px] text-ink-2">Work starts <DatePicker label="Start of the work" value={start} onChange={(d) => setStart(d ?? today())} /></div>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" className="mr-auto -ml-2" onClick={() => setBrowsing(true)}>Browse templates</Button>
          <Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={!label}>Create list</Button>
        </div>
      </form>
    </Dialog>
  );
}
