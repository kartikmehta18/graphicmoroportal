"use client";
import { useState } from "react";
import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { ColorSwatches } from "@/components/shell/name-dialog";
import { Button, ErrorNote, IconButton, Input, Select } from "@/components/ui/controls";
import { Dialog, Popover } from "@/components/ui/overlay";
import { toast } from "@/components/ui/toast";
import { COLORS } from "@/lib/constants";
import { shortId } from "@/lib/data/core";
import { updateSpace } from "@/lib/data/spaces";
import { setStatus } from "@/lib/data/tasks";
import type { Space, Status, StatusKind } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { announce, INSTRUCTIONS, useDragSensors } from "./dnd";

const KINDS: { id: StatusKind; label: string }[] = [{ id: "open", label: "Not started" }, { id: "active", label: "In progress" }, { id: "done", label: "Completed" }];

function StatusRow({ status, onChange, onDelete, blocked }: { status: Status; onChange: (patch: Partial<Status>) => void; onDelete: () => void; blocked: string | null }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition } = useSortable({ id: status.id });
  const name = status.name || "new status";
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className="flex items-center gap-1 bg-surface py-1">
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Move ${name}`} className="cursor-grab touch-none rounded p-0.5 text-ink-3 hover:text-ink"><GripVertical className="size-4" aria-hidden /></button>
      <Popover label={`Color of ${name}`} className="w-56 p-3" trigger={(p) => <button type="button" {...p} aria-label={`Color of ${name}`} className="flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-sunken"><StatusDot status={status} /></button>}>
        <ColorSwatches value={status.color} onChange={(color) => onChange({ color })} />
      </Popover>
      <Input value={status.name} maxLength={40} aria-label="Status name" placeholder="Status name" onChange={(e) => onChange({ name: e.target.value })} className="min-w-0 flex-1" />
      <Select value={status.kind} aria-label={`What ${name} means`} onChange={(e) => onChange({ kind: e.target.value as StatusKind })} className="w-34! shrink-0 px-2! text-[13px]!">{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</Select>
      <IconButton icon={Trash2} label={blocked ?? `Delete ${name}`} disabled={!!blocked} onClick={onDelete} />
    </li>
  );
}

export function StatusEditor({ space, onClose }: { space: Space; onClose: () => void }) {
  const { wid, tasks, statusOf } = useWorkspace();
  const sensors = useDragSensors();
  const [draft, setDraft] = useState(space.statuses);
  /** Deleted status id -> where its tasks go. */
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inStatus = (id: string) => tasks.filter((t) => t.spaceId === space.id && statusOf(t).id === id);
  const lastOf = (s: Status) => s.kind !== "active" && draft.filter((x) => x.kind === s.kind).length === 1;

  const remove = (s: Status, to?: string) => {
    setDraft(draft.filter((x) => x.id !== s.id));
    if (space.statuses.some((x) => x.id === s.id)) {
      const target = to ?? draft.find((x) => x.id !== s.id)!.id;
      // Anything already heading for this status follows it to the new place.
      setTargets({ ...Object.fromEntries(Object.entries(targets).map(([k, v]) => [k, v === s.id ? target : v])), [s.id]: target });
    } else setTargets(Object.fromEntries(Object.entries(targets).map(([k, v]) => [k, v === s.id ? (to ?? draft.find((x) => x.id !== s.id)!.id) : v])));
    setDeleting(null);
  };
  const askRemove = (s: Status) => (inStatus(s.id).length || Object.values(targets).includes(s.id) ? setDeleting(s) : remove(s));

  const save = async () => {
    const next = draft.map((s) => ({ ...s, name: s.name.trim() }));
    const names = next.map((s) => s.name.toLowerCase());
    if (names.some((n) => !n)) return setError("Give every status a name.");
    if (new Set(names).size < names.length) return setError("Two statuses have the same name. Rename one of them.");
    if (!next.some((s) => s.kind === "open") || !next.some((s) => s.kind === "done")) return setError("Keep at least one “Not started” and one “Completed” status.");
    setBusy(true);
    setError(null);
    try {
      const gone = space.statuses.filter((s) => targets[s.id]);
      const moves = gone.flatMap((s) => inStatus(s.id).map((t) => ({ t, to: next.find((n) => n.id === targets[s.id]) ?? next[0] })));
      // Until every task has moved, the old statuses stay so nothing points at a missing one.
      if (moves.length) {
        await updateSpace(wid, space.id, { statuses: [...next, ...gone] });
        await Promise.all(moves.map(({ t, to }) => setStatus(wid, t, to)));
      }
      const flipped = next.filter((s) => { const was = space.statuses.find((x) => x.id === s.id); return was && (was.kind === "done") !== (s.kind === "done"); });
      const affected = flipped.flatMap((s) => inStatus(s.id).map((t) => ({ t, s })));
      await updateSpace(wid, space.id, { statuses: next });
      await Promise.all(affected.map(({ t, s }) => setStatus(wid, t, s)));
      toast("Statuses saved");
      onClose();
    } catch (e) { console.error(e); setError("The statuses did not save. Check your connection and try again."); setBusy(false); }
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => { if (over) setDraft((d) => arrayMove(d, d.findIndex((s) => s.id === active.id), d.findIndex((s) => s.id === over.id))); };
  const nameOf = (id: string) => draft.find((s) => s.id === id)?.name || "status";
  const count = deleting ? inStatus(deleting.id).length : 0;

  return (
    <Dialog title={`Statuses in ${space.name}`} width="max-w-lg" onClose={onClose} footer={deleting ? undefined : <><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={save}>Save statuses</Button></>}>
      {deleting ? (
        <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); remove(deleting, String(new FormData(e.currentTarget).get("to"))); }}>
          <p>{count ? `${count} task${count === 1 ? " is" : "s are"} in “${deleting.name}”.` : `Tasks were about to move into “${deleting.name}”.`} Where should they go?</p>
          <Select name="to" data-autofocus aria-label="Move tasks to">{draft.filter((s) => s.id !== deleting.id).map((s) => <option key={s.id} value={s.id}>{s.name || "Unnamed status"}</option>)}</Select>
          <p className="text-ink-3">Nothing changes until you save.</p>
          <div className="flex justify-end gap-2"><Button onClick={() => setDeleting(null)}>Keep status</Button><Button type="submit" variant="danger">Delete status</Button></div>
        </form>
      ) : (
        <div className="space-y-3">
          {error && <ErrorNote>{error}</ErrorNote>}
          <p className="text-[13px] text-ink-3">Every list in this space uses these. Drag to change the order of groups and board columns.</p>
          <DndContext id="statuses" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ announcements: announce(nameOf, nameOf), screenReaderInstructions: INSTRUCTIONS }}>
            <SortableContext items={draft.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              <ul>{draft.map((s) => <StatusRow key={s.id} status={s} blocked={lastOf(s) ? `Keep at least one “${KINDS.find((k) => k.id === s.kind)!.label}” status` : null} onDelete={() => askRemove(s)} onChange={(patch) => setDraft(draft.map((x) => (x.id === s.id ? { ...x, ...patch } : x)))} />)}</ul>
            </SortableContext>
          </DndContext>
          <Button size="sm" variant="ghost" icon={Plus} onClick={() => setDraft([...draft, { id: shortId(), name: "", color: COLORS[draft.length % COLORS.length], kind: "active" }])}>Add status</Button>
        </div>
      )}
    </Dialog>
  );
}
