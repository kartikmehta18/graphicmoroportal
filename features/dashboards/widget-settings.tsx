"use client";
import { useState, type ReactNode } from "react";
import { Button, Field, Input, Select, Switch, Textarea } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { PRIORITIES } from "@/lib/constants";
import { col } from "@/lib/data/core";
import { useLiveQuery } from "@/lib/live";
import type { Goal, Widget, WidgetType } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { ids, NOBODY, num, SHOWS, str, TYPES, usesDays, VIEWER, WIDGETS, type Config } from "./model";

export function AddWidgetDialog({ onPick, onClose }: { onPick: (t: WidgetType) => void; onClose: () => void }) {
  return (
    <Dialog title="Add a widget" width="max-w-2xl" onClose={onClose}>
      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {TYPES.map((t, i) => {
          const { icon: Icon, label, about } = WIDGETS[t];
          return (
            <li key={t}>
              <button type="button" data-autofocus={i === 0 || undefined} onClick={() => onPick(t)} className="flex w-full items-start gap-3 rounded-lg p-2.5 text-left hover:bg-sunken">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sun-soft text-sun-ink"><Icon className="size-4" aria-hidden /></span>
                <span className="min-w-0"><span className="block text-sm font-medium">{label}</span><span className="block text-[13px] text-ink-3">{about}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

type Set = (patch: Config) => void;
const PLACED: WidgetType[] = ["number", "tasks", "status", "workload", "completed", "time"];
const PEOPLE: WidgetType[] = ["number", "tasks", "status", "completed", "updates", "posts", "time"];

export function WidgetSettings({ widget, isNew, onSave, onClose }: { widget: Widget; isNew?: boolean; onSave: (title: string, config: Config) => void; onClose: () => void }) {
  const [title, setTitle] = useState(widget.title);
  const [config, setConfig] = useState(widget.config);
  const set: Set = (patch) => setConfig((c) => ({ ...c, ...patch }));
  const { type } = widget;
  const filters = type === "number" || type === "tasks";
  return (
    <Dialog title={isNew ? `Add ${WIDGETS[type].label.toLowerCase()}` : "Widget settings"} width="max-w-lg" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave(title.trim() || WIDGETS[type].label, config); }}>
        <Field label="Title">{(p) => <Input {...p} data-autofocus maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {filters && <Pick label="Which tasks" value={str(config, "show")} onChange={(show) => set({ show })}>{SHOWS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Pick>}
          {filters && usesDays(str(config, "show")) && <Days config={config} set={set} label="How many days" options={[3, 7, 14, 30, 90]} />}
          {PLACED.includes(type) && <Place config={config} set={set} withList={filters} />}
          {PEOPLE.includes(type) && <Who config={config} set={set} type={type} />}
          {filters && <Pick label="Priority" value={str(config, "priority")} onChange={(priority) => set({ priority })}><option value="">Any priority</option>{PRIORITIES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}<option value={NOBODY}>No priority</option></Pick>}
          {filters && <Tag config={config} set={set} />}
          {type === "tasks" && <Pick label="Sort by" value={str(config, "sort")} onChange={(sort) => set({ sort })}><option value="due">Due date</option><option value="priority">Priority</option><option value="updated">Last changed</option></Pick>}
          {type === "completed" && <Days config={config} set={set} label="Period" options={[7, 30, 90]} last />}
          {type === "time" && <Days config={config} set={set} label="Period" options={[7, 14, 30, 90]} last />}
          {type === "time" && <Pick label="One bar per" value={str(config, "by")} onChange={(by) => set({ by })}><option value="person">Person</option><option value="space">Space</option><option value="task">Task</option></Pick>}
          {type === "posts" && <Days config={config} set={set} label="Look ahead" options={[7, 14, 30, 90]} />}
          {type === "updates" && <Pick label="How many" value={String(num(config, "limit", 5))} onChange={(n) => set({ limit: Number(n) })}>{[3, 5, 10, 20].map((n) => <option key={n} value={n}>Latest {n}</option>)}</Pick>}
        </div>
        {type === "status" && <div className="flex items-center justify-between gap-3 text-sm"><span>Include finished tasks</span><Switch label="Include finished tasks" checked={config.done === true} onChange={(done) => set({ done })} /></div>}
        {type === "goals" && <Goals config={config} set={set} />}
        {type === "note" && <Field label="Text" hint="Markdown works: **bold**, # heading, - list, - [ ] checkbox.">{(p) => <Textarea {...p} rows={9} maxLength={10000} value={str(config, "text")} onChange={(e) => set({ text: e.target.value })} />}</Field>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">{isNew ? "Add widget" : "Save"}</Button></div>
      </form>
    </Dialog>
  );
}
function Pick({ label, value, onChange, children, gone }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode; /** Shown when the saved choice no longer exists. */ gone?: string | false }) {
  return <Field label={label}>{(p) => <Select {...p} value={value} onChange={(e) => onChange(e.target.value)}>{gone && <option value={value}>{gone}</option>}{children}</Select>}</Field>;
}
const Days = ({ config, set, label, options, last }: { config: Config; set: Set; label: string; options: number[]; last?: boolean }) => (
  <Pick label={label} value={String(num(config, "days", 7))} onChange={(d) => set({ days: Number(d) })}>{options.map((n) => <option key={n} value={n}>{last ? `Last ${n} days` : `${n} days`}</option>)}</Pick>
);
function Place({ config, set, withList }: { config: Config; set: Set; withList: boolean }) {
  const { spaces, lists } = useWorkspace();
  const list = str(config, "listId");
  const space = str(config, "spaceId");
  const value = list ? `l:${list}` : space ? `s:${space}` : "";
  const known = !value || (list ? lists.some((l) => l.id === list) : spaces.some((s) => s.id === space));
  return (
    <Pick label={withList ? "Space or list" : "Space"} value={value} gone={!known && "Deleted"} onChange={(v) => set({ spaceId: v.startsWith("s:") ? v.slice(2) : "", ...(withList ? { listId: v.startsWith("l:") ? v.slice(2) : "" } : {}) })}>
      <option value="">All spaces</option>
      {withList ? spaces.map((s) => <optgroup key={s.id} label={s.name}><option value={`s:${s.id}`}>All of {s.name}</option>{lists.filter((l) => l.spaceId === s.id).map((l) => <option key={l.id} value={`l:${l.id}`}>{l.name}</option>)}</optgroup>)
        : spaces.map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name}</option>)}
    </Pick>
  );
}
function Who({ config, set, type }: { config: Config; set: Set; type: WidgetType }) {
  const { members } = useWorkspace();
  const value = str(config, "person");
  const known = ["", VIEWER, NOBODY].includes(value) || members.some((m) => m.id === value);
  return (
    <Pick label="Person" value={value} gone={!known && "Former teammate"} onChange={(person) => set({ person })}>
      <option value="">Everyone</option><option value={VIEWER}>Whoever is looking</option>
      {["number", "tasks", "status"].includes(type) && <option value={NOBODY}>Without an owner</option>}
      {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
    </Pick>
  );
}
function Tag({ config, set }: { config: Config; set: Set }) {
  const { tasks } = useWorkspace();
  const value = str(config, "tag");
  const tags = [...new Set([...tasks.flatMap((t) => t.tags), ...(value ? [value] : [])])].sort();
  return <Pick label="Tag" value={value} onChange={(tag) => set({ tag })}><option value="">Any tag</option>{tags.map((t) => <option key={t} value={t}>{t}</option>)}</Pick>;
}
function Goals({ config, set }: { config: Config; set: Set }) {
  const { wid, uid } = useWorkspace();
  const { data } = useLiveQuery<Goal>(`goals/${wid}/${uid}`, () => col(wid, "goals"));
  const picked = ids(config, "goalIds");
  const goals = data.filter((g) => !g.archived || picked.includes(g.id)).sort((a, b) => a.name.localeCompare(b.name));
  if (!goals.length) return <p className="text-[13px] text-ink-3">There are no goals yet. New goals show up in this widget on their own.</p>;
  return (
    <fieldset>
      <legend className="text-[13px] font-medium text-ink-2">Goals</legend>
      <p className="text-xs text-ink-3">Pick none to always show every active goal.</p>
      <div className="mt-1.5 max-h-48 overflow-y-auto">
        {goals.map((g) => (
          <label key={g.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-sunken">
            <input type="checkbox" className="accent-brand" checked={picked.includes(g.id)} onChange={(e) => set({ goalIds: e.target.checked ? [...picked, g.id] : picked.filter((x) => x !== g.id && data.some((d) => d.id === x)) })} /><span className="truncate">{g.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
