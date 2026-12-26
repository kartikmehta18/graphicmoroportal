"use client";
import { useState, type ReactNode } from "react";
import { Info, Plus, X } from "lucide-react";
import { Button, ErrorNote, Field, IconButton, Input, Select, Textarea } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { toast } from "@/components/ui/toast";
import { check, describe, type Draft } from "@/lib/automation/describe";
import { MAX_ACTIONS, MAX_CONDITIONS, NONE } from "@/lib/automation/engine";
import { PRIORITIES } from "@/lib/constants";
import { createAutomation, updateAutomation } from "@/lib/data/automations";
import type { AutomationAction, AutomationCondition, AutomationTrigger, Priority } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { useNames } from "./use-names";

type TriggerKey = AutomationTrigger["type"] | "finished";
const TRIGGERS: { id: TriggerKey; label: string }[] = [
  { id: "created", label: "a task is added" }, { id: "finished", label: "a task is finished" }, { id: "status", label: "a task changes status" },
  { id: "assigned", label: "a task gets a new assignee" }, { id: "priority", label: "a task’s priority changes" }, { id: "due", label: "a due date is near or passed" },
];
const TRIGGER: Record<TriggerKey, AutomationTrigger> = {
  created: { type: "created" }, finished: { type: "status", to: null, toKind: "done" }, status: { type: "status", to: null, toKind: null },
  assigned: { type: "assigned" }, priority: { type: "priority", to: null }, due: { type: "due", offsetDays: -1 },
};
const ACTIONS: { id: AutomationAction["type"]; label: string }[] = [
  { id: "setStatus", label: "set the status" }, { id: "setPriority", label: "set the priority" }, { id: "assign", label: "assign" }, { id: "unassign", label: "unassign" },
  { id: "addTag", label: "add a tag" }, { id: "removeTag", label: "remove a tag" }, { id: "setDue", label: "set the due date" }, { id: "moveToList", label: "move it to a list" },
  { id: "comment", label: "write a comment" }, { id: "notify", label: "notify" }, { id: "postToChannel", label: "post in a channel" },
];
const FIELDS: { id: AutomationCondition["field"]; label: string }[] = [{ id: "priority", label: "priority" }, { id: "tag", label: "tag" }, { id: "assignee", label: "assignee" }, { id: "list", label: "list" }];
const HINTS: Partial<Record<TriggerKey, string>> = {
  created: "Counts tasks people add by hand or from a template. Form answers and repeats of a finished task do not count.",
  assigned: "Also runs for new tasks that start with an assignee.",
  priority: "Runs when the priority of an existing task is changed.",
};
const ITEM = "h-8! w-auto! min-w-0 max-w-full text-[13px]! pr-7";

/** Sentence-style editor for one automation. */
export function Builder({ id, initial, onClose }: { id: string | null; initial: Draft; onClose: () => void }) {
  const { wid, spaces, lists, statusesOf } = useWorkspace();
  const names = useNames();
  const [d, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const patch = (p: Partial<Draft>) => setDraft((x) => ({ ...x, ...p }));
  const errors = check(d, names);
  const shown = tried ? errors : null;
  const t = d.trigger;
  const key: TriggerKey = t.type === "status" && !t.to && t.toKind === "done" ? "finished" : t.type;
  const statuses = statusesOf(d.spaceId);

  const save = async () => {
    setTried(true);
    if (errors) return;
    setBusy(true);
    try {
      await (id ? updateAutomation(wid, id, d) : createAutomation(wid, d));
      toast(id ? "Automation saved" : "Automation is on");
      onClose();
    } catch (e) { console.error(e); setFailed(true); setBusy(false); }
  };
  const setAction = (i: number, a: AutomationAction) => patch({ actions: d.actions.map((x, n) => (n === i ? a : x)) });
  const setCondition = (i: number, c: AutomationCondition) => patch({ conditions: d.conditions.map((x, n) => (n === i ? c : x)) });

  return (
    <Dialog title={id ? "Edit automation" : "New automation"} width="max-w-2xl" onClose={onClose} footer={<>
      <Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => void save()}>{id ? "Save" : "Turn on"}</Button>
    </>}>
      <div className="space-y-5">
        {failed && <ErrorNote>The automation did not save. Check your connection and try again. Only its creator or an admin can change it.</ErrorNote>}
        <Field label="Name" error={shown?.name}>{(p) => <Input {...p} data-autofocus maxLength={80} value={d.name} placeholder="For example: Tell the client team" onChange={(e) => patch({ name: e.target.value })} />}</Field>

        <Part word="In" error={shown?.place}>
          <Select aria-label="Space" className={ITEM} value={d.spaceId} onChange={(e) => patch({ spaceId: e.target.value, listId: null })}>
            {!names.space(d.spaceId) && <option value={d.spaceId}>Choose a space</option>}{spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select aria-label="List to watch" className={ITEM} value={d.listId ?? ""} onChange={(e) => patch({ listId: e.target.value || null })}>
            <option value="">every list</option>{d.listId && !names.list(d.listId) && <option value={d.listId}>Deleted list</option>}{lists.filter((l) => l.spaceId === d.spaceId).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
        </Part>

        <Part word="When" error={shown?.trigger}>
          <Select aria-label="What happens" className={ITEM} value={key} onChange={(e) => patch({ trigger: TRIGGER[e.target.value as TriggerKey] })}>{TRIGGERS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select>
          {key === "status" && t.type === "status" && (
            <Select aria-label="New status" className={ITEM} value={t.to ?? (t.toKind ? `kind:${t.toKind}` : "")} onChange={(e) => {
              const v = e.target.value;
              patch({ trigger: v.startsWith("kind:") ? { type: "status", to: null, toKind: v.slice(5) as "open" } : { type: "status", to: v || null, toKind: null } });
            }}>
              <option value="">to anything else</option>
              <optgroup label="To one status">{statuses.map((s) => <option key={s.id} value={s.id}>to {s.name}</option>)}{t.to && !names.status(d.spaceId, t.to) && <option value={t.to}>Deleted status</option>}</optgroup>
              <optgroup label="To a kind of status"><option value="kind:active">to any “in progress” status</option><option value="kind:open">to any “not started” status</option></optgroup>
            </Select>
          )}
          {t.type === "priority" && <Select aria-label="New priority" className={ITEM} value={t.to ?? ""} onChange={(e) => patch({ trigger: { type: "priority", to: (e.target.value || null) as Priority | null } })}><option value="">to anything else</option>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>to {p.label}</option>)}</Select>}
          {t.type === "due" && <DueOffset value={t.offsetDays} onChange={(offsetDays) => patch({ trigger: { type: "due", offsetDays } })} />}
          {t.type === "due" ? (
            <Note warn>This kind only runs while the scheduled job is running (npm run jobs, or a scheduler). It looks at open tasks once a day.</Note>
          ) : HINTS[key] && <Note>{HINTS[key]}</Note>}
        </Part>

        <Part word="If">
          {d.conditions.length === 0 && <span className="text-[13px] text-ink-3">Every task counts.</span>}
          {d.conditions.map((c, i) => (
            <Line key={i} label={`Condition ${i + 1}`} error={shown?.conditions[i]} onRemove={() => patch({ conditions: d.conditions.filter((_, n) => n !== i) })}>
              {i > 0 && <span className="text-[13px] text-ink-3">and</span>}
              <Condition c={c} onChange={(x) => setCondition(i, x)} spaceId={d.spaceId} />
            </Line>
          ))}
          {d.conditions.length < MAX_CONDITIONS && <Button size="sm" variant="ghost" icon={Plus} className="-ml-1" onClick={() => patch({ conditions: [...d.conditions, { field: "priority", op: "is", value: "high" }] })}>Add a condition</Button>}
        </Part>

        <Part word="Then" error={shown?.form}>
          {d.actions.map((a, i) => (
            <Line key={i} label={`Action ${i + 1}`} error={shown?.actions[i]} onRemove={d.actions.length > 1 ? () => patch({ actions: d.actions.filter((_, n) => n !== i) }) : undefined}>
              <Action a={a} onChange={(x) => setAction(i, x)} spaceId={d.spaceId} />
            </Line>
          ))}
          {d.actions.length < MAX_ACTIONS && <Button size="sm" variant="ghost" icon={Plus} className="-ml-1" onClick={() => patch({ actions: [...d.actions, { type: "setPriority", priority: "high" }] })}>Add an action</Button>}
        </Part>

        <div aria-live="polite" className="rounded-lg bg-sunken px-3 py-2.5 text-[13px] text-ink-2 wrap-anywhere">{errors ? "Fill in the parts above to see it as one sentence." : describe(d, names)}</div>
        {shown && <p role="alert" className="text-[13px] text-danger">Something is still missing. Look for the notes in red.</p>}
      </div>
    </Dialog>
  );
}

function Part({ word, error, children }: { word: string; error?: string; children: ReactNode }) {
  return (
    <fieldset className="grid grid-cols-1 gap-x-3 gap-y-1.5 sm:grid-cols-[3.25rem_minmax(0,1fr)]">
      <legend className="sr-only">{word}</legend>
      <span aria-hidden className="text-sm leading-8 font-semibold">{word}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}{error && <p className="w-full text-xs text-danger">{error}</p>}</div>
    </fieldset>
  );
}
function Line({ label, error, onRemove, children }: { label: string; error?: string; onRemove?: () => void; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="w-full">
      <div className="flex items-start gap-1"><div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>{onRemove && <IconButton icon={X} label={`Remove ${label.toLowerCase()}`} onClick={onRemove} />}</div>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
const Note = ({ warn, children }: { warn?: boolean; children: ReactNode }) => (
  <p className={warn ? "flex w-full items-start gap-1.5 rounded-lg bg-sun-soft px-2.5 py-2 text-xs text-sun-ink" : "flex w-full items-start gap-1.5 text-xs text-ink-3"}><Info className="mt-px size-3.5 shrink-0" aria-hidden />{children}</p>
);

/** A number box that may be empty while someone is typing. */
function Days({ value, label, onChange }: { value: number; label: string; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  return <Input type="number" min={0} aria-label={label} className="h-8! w-18!" value={text} onChange={(e) => { setText(e.target.value); onChange(e.target.value === "" ? NaN : Number(e.target.value)); }} />;
}
function DueOffset({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [side, setSide] = useState(value === 0 ? "on" : value < 0 ? "before" : "after");
  const n = Math.abs(value);
  return (
    <>
      {side !== "on" && <><Days key={side} label="Days" value={n} onChange={(x) => onChange(side === "before" && x ? -x : x)} /><span className="text-[13px]">{n === 1 ? "day" : "days"}</span></>}
      <Select aria-label="Before or after" className={ITEM} value={side} onChange={(e) => { const s = e.target.value; setSide(s); onChange(s === "on" ? 0 : s === "before" ? -(n || 1) : n || 1); }}>
        <option value="before">before the due date</option><option value="on">on the due date</option><option value="after">after the due date</option>
      </Select>
    </>
  );
}

function PersonSelect({ value, onChange, none }: { value: string; onChange: (id: string) => void; none?: boolean }) {
  const { members } = useWorkspace();
  const gone = value && value !== NONE && !members.some((m) => m.id === value);
  return <Select aria-label="Person" className={ITEM} value={value} onChange={(e) => onChange(e.target.value)}>{!value && <option value="">Choose a person</option>}{none && <option value={NONE}>nobody</option>}{gone && <option value={value}>Someone who left</option>}{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>;
}
function ListSelect({ value, onChange, spaceId }: { value: string; onChange: (id: string) => void; spaceId?: string }) {
  const { lists, spaces } = useWorkspace();
  return (
    <Select aria-label="List" className={ITEM} value={value} onChange={(e) => onChange(e.target.value)}>
      {!lists.some((l) => l.id === value) && <option value={value}>{value ? "Deleted list" : "Choose a list"}</option>}
      {spaces.filter((s) => !spaceId || s.id === spaceId).map((s) => <optgroup key={s.id} label={s.name}>{lists.filter((l) => l.spaceId === s.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}
    </Select>
  );
}
function TagInput({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  const { tasks } = useWorkspace();
  const known = [...new Set(tasks.flatMap((t) => t.tags))].sort().slice(0, 100);
  return <><Input aria-label="Tag" list="automation-tags" maxLength={40} placeholder="Tag" className="h-8! w-36!" value={value} onChange={(e) => onChange(e.target.value)} /><datalist id="automation-tags">{known.map((t) => <option key={t} value={t} />)}</datalist></>;
}

function Condition({ c, onChange, spaceId }: { c: AutomationCondition; onChange: (c: AutomationCondition) => void; spaceId: string }) {
  const start = { priority: "high", tag: "", assignee: NONE, list: "" };
  return (
    <>
      <Select aria-label="Property" className={ITEM} value={c.field} onChange={(e) => { const field = e.target.value as AutomationCondition["field"]; onChange({ field, op: "is", value: start[field] }); }}>{FIELDS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</Select>
      <Select aria-label="Is or is not" className={ITEM} value={c.op} onChange={(e) => onChange({ ...c, op: e.target.value as "is" })}><option value="is">{c.field === "tag" ? "includes" : "is"}</option><option value="isNot">{c.field === "tag" ? "does not include" : "is not"}</option></Select>
      {c.field === "priority" && <Select aria-label="Priority" className={ITEM} value={c.value} onChange={(e) => onChange({ ...c, value: e.target.value })}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}<option value={NONE}>empty</option></Select>}
      {c.field === "tag" && <TagInput value={c.value} onChange={(value) => onChange({ ...c, value })} />}
      {c.field === "assignee" && <PersonSelect none value={c.value} onChange={(value) => onChange({ ...c, value })} />}
      {c.field === "list" && <ListSelect spaceId={spaceId} value={c.value} onChange={(value) => onChange({ ...c, value })} />}
    </>
  );
}

function Action({ a, onChange, spaceId }: { a: AutomationAction; onChange: (a: AutomationAction) => void; spaceId: string }) {
  const { statusesOf, channels } = useWorkspace();
  const statuses = statusesOf(spaceId);
  const text = "text" in a ? a.text : "";
  const start: Record<AutomationAction["type"], AutomationAction> = {
    setStatus: { type: "setStatus", statusId: "" }, setPriority: { type: "setPriority", priority: "high" }, assign: { type: "assign", userId: "" }, unassign: { type: "unassign", userId: "" },
    addTag: { type: "addTag", tag: "" }, removeTag: { type: "removeTag", tag: "" }, setDue: { type: "setDue", inDays: 3 }, moveToList: { type: "moveToList", listId: "" },
    comment: { type: "comment", text }, notify: { type: "notify", target: "assignees", userId: null, text }, postToChannel: { type: "postToChannel", channelId: "", text },
  };
  const rooms = channels.filter((c) => c.type === "channel");
  const room = a.type === "postToChannel" ? rooms.find((c) => c.id === a.channelId) : undefined;
  return (
    <>
      <Select aria-label="What to do" className={ITEM} value={a.type} onChange={(e) => onChange(start[e.target.value as AutomationAction["type"]])}>{ACTIONS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select>
      {a.type === "setStatus" && <Select aria-label="Status" className={ITEM} value={a.statusId} onChange={(e) => onChange({ ...a, statusId: e.target.value })}>{!statuses.some((s) => s.id === a.statusId) && <option value={a.statusId}>{a.statusId ? "Deleted status" : "Choose a status"}</option>}{statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
      {a.type === "setPriority" && <Select aria-label="Priority" className={ITEM} value={a.priority ?? ""} onChange={(e) => onChange({ ...a, priority: (e.target.value || null) as Priority | null })}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}<option value="">no priority</option></Select>}
      {(a.type === "assign" || a.type === "unassign") && <PersonSelect value={a.userId} onChange={(userId) => onChange({ ...a, userId })} />}
      {(a.type === "addTag" || a.type === "removeTag") && <TagInput value={a.tag} onChange={(tag) => onChange({ ...a, tag })} />}
      {a.type === "setDue" && <><span className="text-[13px]">to</span><Days label="Days from then" value={a.inDays} onChange={(inDays) => onChange({ ...a, inDays })} /><span className="text-[13px]">days from that day</span></>}
      {a.type === "moveToList" && <ListSelect value={a.listId} onChange={(listId) => onChange({ ...a, listId })} />}
      {a.type === "notify" && (
        <>
          <Select aria-label="Who to notify" className={ITEM} value={a.target} onChange={(e) => onChange({ ...a, target: e.target.value as "user", userId: null })}><option value="assignees">the assignees</option><option value="creator">whoever created it</option><option value="user">one person</option></Select>
          {a.target === "user" && <PersonSelect value={a.userId ?? ""} onChange={(userId) => onChange({ ...a, userId })} />}
        </>
      )}
      {a.type === "postToChannel" && <Select aria-label="Channel" className={ITEM} value={a.channelId} onChange={(e) => onChange({ ...a, channelId: e.target.value })}>{!room && <option value={a.channelId}>{a.channelId ? "Channel you can’t see" : "Choose a channel"}</option>}{rooms.map((c) => <option key={c.id} value={c.id}>#{c.name}{c.private ? " (private)" : ""}</option>)}</Select>}
      {(a.type === "comment" || a.type === "notify" || a.type === "postToChannel") && (
        <Textarea aria-label="Text" rows={2} maxLength={a.type === "notify" ? 200 : 1000} className="min-h-14! text-[13px]!" placeholder="What should it say?" value={a.text} onChange={(e) => onChange({ ...a, text: e.target.value })} />
      )}
      {a.type === "postToChannel" && <Note>{room?.private ? "Only people in this private channel can post there. Changes by anyone else will not be posted." : "The message links to the task and names this automation."}</Note>}
    </>
  );
}
