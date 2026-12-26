"use client";
import { useState } from "react";
import { DatePicker, PeoplePicker } from "@/components/pickers";
import { ColorSwatches } from "@/components/shell/name-dialog";
import { AvatarStack } from "@/components/ui/avatar";
import { Button, ErrorNote, Field, Input, Select, Tabs, Textarea } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { COLORS } from "@/lib/constants";
import { addTarget, createGoal, editTarget, reportTarget, updateGoal, type GoalInput } from "@/lib/data/goals";
import { today } from "@/lib/dates";
import type { Goal, GoalTarget } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { amount, CURRENCIES } from "./progress";

export const DATES_CROSSED = "The due date has to be on or after the start date.";
const NOT_SAVED = "That did not save. Check your connection and try again.";
const TOO_LATE = "That did not save. A teammate may have deleted it, or the connection dropped.";

export function GoalDialog({ goal, onClose, onCreated }: { goal?: Goal; onClose: () => void; onCreated?: (id: string) => void }) {
  const { wid, uid, person } = useWorkspace();
  const [v, setV] = useState<GoalInput>(() => (goal
    ? { name: goal.name, description: goal.description, ownerIds: goal.ownerIds, startDate: goal.startDate, dueDate: goal.dueDate, color: goal.color }
    : { name: "", description: "", ownerIds: [uid], startDate: today(), dueDate: null, color: COLORS[0] }));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const set = (patch: Partial<GoalInput>) => setV((x) => ({ ...x, ...patch }));
  const crossed = !!v.startDate && !!v.dueDate && v.dueDate < v.startDate;
  const save = async () => {
    if (!v.name.trim() || crossed) return;
    setBusy(true);
    try {
      const input = { ...v, name: v.name.trim(), description: v.description.trim() };
      if (goal) await updateGoal(wid, goal.id, input);
      else onCreated?.(await createGoal(wid, input));
      onClose();
    } catch (e) { console.error(e); setFailed(true); setBusy(false); }
  };
  return (
    <Dialog title={goal ? "Edit goal" : "New goal"} width="max-w-lg" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {failed && <ErrorNote>{NOT_SAVED}</ErrorNote>}
        <Field label="Goal">{(p) => <Input {...p} data-autofocus maxLength={120} value={v.name} placeholder="Grow the newsletter" onChange={(e) => set({ name: e.target.value })} />}</Field>
        <Field label="Why it matters (optional)">{(p) => <Textarea {...p} rows={2} maxLength={5000} value={v.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-ink-2">
          <span className="flex items-center gap-1">Owners
            <PeoplePicker label="Owners" value={v.ownerIds} onToggle={(id) => set({ ownerIds: v.ownerIds.includes(id) ? v.ownerIds.filter((x) => x !== id) : [...v.ownerIds, id] })}>
              {v.ownerIds.length ? <AvatarStack people={v.ownerIds.map(person)} /> : <span className="text-ink-3">Choose</span>}
            </PeoplePicker>
          </span>
          <span className="flex items-center gap-1">Start<DatePicker label="Start date" value={v.startDate} onChange={(startDate) => set({ startDate })} /></span>
          <span className="flex items-center gap-1">Due<DatePicker value={v.dueDate} onChange={(dueDate) => set({ dueDate })} /></span>
        </div>
        {crossed ? <p role="alert" className="text-[13px] text-danger">{DATES_CROSSED}</p> : !v.dueDate && <p className="text-[13px] text-ink-3">Set a due date to see whether the goal is on track.</p>}
        <ColorSwatches value={v.color} onChange={(color) => set({ color })} />
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={!v.name.trim() || crossed}>{goal ? "Save goal" : "Create goal"}</Button></div>
      </form>
    </Dialog>
  );
}

/** Accepts 1200, 1,200, 12,34,567, 1 200 and 12.5. A lone decimal comma is refused rather than guessed. */
export function parseAmount(s: string): number | null {
  const tight = s.trim().replace(/[\s\u00a0](?=\d)/g, "");
  const clean = /^-?\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(tight) ? tight.replaceAll(",", "") : tight;
  const n = Number(clean);
  return clean && Number.isFinite(n) && Math.abs(n) <= 1e12 ? n : null;
}
const NEED_NUMBER = "Type a number, such as 1200 or 12.5.";
type Kind = GoalTarget["kind"];
const KINDS: { id: Kind; label: string }[] = [{ id: "number", label: "Number" }, { id: "money", label: "Money" }, { id: "yesno", label: "Yes or no" }, { id: "tasks", label: "Finished tasks" }];

export function TargetDialog({ goal, target, onClose }: { goal: Goal; target?: GoalTarget; onClose: () => void }) {
  const { wid, spaces, lists } = useWorkspace();
  const [kind, setKind] = useState<Kind>(target?.kind ?? "number");
  const [name, setName] = useState(target?.name ?? "");
  const [start, setStart] = useState(String(target?.start ?? 0));
  const [end, setEnd] = useState(target ? String(target.target) : "");
  const [unit, setUnit] = useState(target?.kind === "number" ? target.unit : "");
  const [currency, setCurrency] = useState(target?.kind === "money" ? target.unit : (goal.targets.find((t) => t.kind === "money")?.unit ?? CURRENCIES[0]));
  const [listIds, setLists] = useState<string[]>((target?.listIds ?? []).filter((id) => lists.some((l) => l.id === id)));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const measured = kind === "number" || kind === "money";
  const from = parseAmount(start);
  const to = parseAmount(end);
  const shown = { kind, unit: kind === "money" ? currency : unit.trim() };
  const noList = kind === "tasks" && !listIds.length;
  const save = async () => {
    setTried(true);
    if (!name.trim() || (measured && (from === null || to === null)) || noList) return;
    setBusy(true);
    const input = { name, kind, start: measured ? from! : 0, target: measured ? to! : kind === "yesno" ? 1 : 0, unit: measured ? shown.unit : "", listIds: kind === "tasks" ? listIds : [] };
    const ok = await attempt((target ? editTarget(wid, goal.id, target.id, input) : addTarget(wid, goal.id, input)).then(() => true), TOO_LATE);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog title={target ? "Edit target" : "Add a target"} width="max-w-lg" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {!target && <div className="flex"><Tabs<Kind> label="How it is measured" value={kind} onChange={setKind} items={KINDS} /></div>}
        <Field label="Target" error={tried && !name.trim() ? "Say what you want to reach." : null}>
          {(p) => <Input {...p} data-autofocus maxLength={120} value={name} placeholder={{ number: "Subscribers", money: "Monthly sales", yesno: "Sign the venue contract", tasks: "Finish the launch tasks" }[kind]} onChange={(e) => setName(e.target.value)} />}
        </Field>
        {measured && (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Field label="Start" error={tried && from === null ? NEED_NUMBER : null}>{(p) => <Input {...p} inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
              <Field label="Reach" error={tried && to === null ? NEED_NUMBER : null}>{(p) => <Input {...p} inputMode="decimal" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
              {kind === "money"
                ? <Field label="Currency">{(p) => <Select {...p} value={currency} onChange={(e) => setCurrency(e.target.value)}>{[...new Set([currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
                : <Field label="Unit (optional)">{(p) => <Input {...p} maxLength={20} value={unit} placeholder="people" onChange={(e) => setUnit(e.target.value)} />}</Field>}
            </div>
            {from !== null && to !== null && <p className="text-[13px] text-ink-3">{from === to ? `Start and goal are the same, so this counts as reached only while the value is exactly ${amount(shown, to)}.` : from > to ? `Going down from ${amount(shown, from)} to ${amount(shown, to)}.` : `Going up from ${amount(shown, from)} to ${amount(shown, to)}.`}</p>}
          </>
        )}
        {kind === "yesno" && !target && <p className="text-[13px] text-ink-3">Counts as 0% until someone marks it done.</p>}
        {kind === "tasks" && (
          <fieldset className="space-y-1.5">
            <legend className="text-[13px] font-medium text-ink-2">Count finished tasks in</legend>
            <div className="max-h-56 overflow-y-auto rounded-lg border border-line-strong p-1.5">
              {spaces.map((s) => {
                const inside = lists.filter((l) => l.spaceId === s.id);
                return inside.length > 0 && (
                  <div key={s.id} role="group" aria-label={s.name}>
                    <p className="px-2 pt-1 text-xs text-ink-3">{s.name}</p>
                    {inside.map((l) => <label key={l.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-sunken has-focus-visible:outline-2 has-focus-visible:outline-brand"><input type="checkbox" className="size-4 accent-brand" checked={listIds.includes(l.id)} onChange={() => setLists(listIds.includes(l.id) ? listIds.filter((x) => x !== l.id) : [...listIds, l.id])} /><span className="min-w-0 truncate">{l.name}</span></label>)}
                  </div>
                );
              })}
              {!lists.length && <p className="p-2 text-[13px] text-ink-3">There are no lists yet. Add one from the sidebar.</p>}
            </div>
            <p className={tried && noList ? "text-xs text-danger" : "text-xs text-ink-3"}>{tried && noList ? "Pick at least one list." : "The numbers update by themselves. Subtasks don’t count separately."}</p>
          </fieldset>
        )}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>{target ? "Save target" : "Add target"}</Button></div>
      </form>
    </Dialog>
  );
}

export function ReportDialog({ goal, target, onClose }: { goal: Goal; target: GoalTarget; onClose: () => void }) {
  const { wid } = useWorkspace();
  const yesno = target.kind === "yesno";
  const [text, setText] = useState(String(target.current));
  const [done, setDone] = useState(!target.current);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const value = yesno ? Number(done) : parseAmount(text);
  const save = async () => {
    setTried(true);
    if (value === null) return;
    setBusy(true);
    const ok = await attempt(reportTarget(wid, goal.id, target.id, value, note).then(() => true), TOO_LATE);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog title={`Update “${target.name}”`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {yesno ? <div className="flex"><Tabs label="Is it done?" value={done ? "yes" : "no"} onChange={(x) => setDone(x === "yes")} items={[{ id: "no", label: "Not yet" }, { id: "yes", label: "Done" }]} /></div> : (
          <Field label={`Where it stands now${target.unit ? ` (${target.unit})` : ""}`} error={tried && value === null ? NEED_NUMBER : null} hint={`Last reported: ${amount(target, target.current)}. The goal is ${amount(target, target.target)}.`}>
            {(p) => <Input {...p} data-autofocus inputMode="decimal" value={text} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} />}
          </Field>
        )}
        <Field label="Note (optional)">{(p) => <Input {...p} maxLength={300} value={note} placeholder="What changed?" onChange={(e) => setNote(e.target.value)} />}</Field>
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Save update</Button></div>
      </form>
    </Dialog>
  );
}
