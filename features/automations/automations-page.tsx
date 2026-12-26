"use client";
import { useState } from "react";
import { AlertTriangle, Copy, MoreHorizontal, Pencil, Plus, Trash2, Zap } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, EmptyState, ErrorNote, IconButton, Select, Spinner, Switch } from "@/components/ui/controls";
import { ConfirmDialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { broken, describe, type Draft } from "@/lib/automation/describe";
import { usable } from "@/lib/automation/engine";
import { automationsCol, createAutomation, deleteAutomation, updateAutomation } from "@/lib/data/automations";
import { useLiveQuery } from "@/lib/live";
import type { Automation } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { Builder } from "./builder";
import { useNames } from "./use-names";

const draftOf = ({ name, enabled, spaceId, listId, trigger, conditions, actions }: Automation): Draft => ({ name, enabled, spaceId, listId, trigger, conditions, actions });

export function AutomationsPage() {
  const { wid, uid, isAdmin, spaces, lists, channels, workspace, person, members } = useWorkspace();
  const names = useNames();
  const { data, loading, error } = useLiveQuery<Automation>(`automations/${wid}/${uid}`, () => automationsCol(wid));
  const [spaceId, setSpaceId] = useState("");
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [deleting, setDeleting] = useState<Automation | null>(null);

  const all = data.filter(usable).sort((a, b) => a.name.localeCompare(b.name));
  const shown = all.filter((a) => !spaceId || a.spaceId === spaceId);
  const known = new Set(spaces.map((s) => s.id));
  const groups = [...spaces.map((s) => ({ id: s.id, name: s.name, items: shown.filter((a) => a.spaceId === s.id) })), { id: "gone", name: "Deleted spaces", items: shown.filter((a) => !known.has(a.spaceId)) }].filter((g) => g.items.length);
  const usesDates = all.some((a) => a.enabled && a.trigger.type === "due");
  const place = spaceId || (lists[0]?.spaceId ?? spaces[0]?.id ?? "");
  const blank: Draft = { name: "", enabled: true, spaceId: place, listId: null, trigger: { type: "status", to: null, toKind: "done" }, conditions: [], actions: [{ type: "notify", target: "creator", userId: null, text: "" }] };
  const general = channels.find((c) => c.type === "channel" && !c.private);
  const ideas: { label: string; draft: Draft }[] = [
    ...(general ? [{ label: `Post in #${general.name} when a task is finished`, draft: { ...blank, name: "Finished work", actions: [{ type: "postToChannel" as const, channelId: general.id, text: "This one is done." }] } }] : []),
    { label: "Raise the priority the day before a task is due", draft: { ...blank, name: "Due tomorrow", trigger: { type: "due", offsetDays: -1 }, actions: [{ type: "setPriority", priority: "high" }, { type: "notify", target: "assignees", userId: null, text: "This is due tomorrow." }] } },
    { label: "Tell the creator when a task gets urgent", draft: { ...blank, name: "Urgent work", trigger: { type: "priority", to: "urgent" }, actions: [{ type: "notify", target: "creator", userId: null, text: "This is urgent now." }] } },
  ];
  const mayEdit = (a: Automation) => a.createdBy === uid || isAdmin;
  const copy = async (a: Automation) => {
    if (await attempt(createAutomation(wid, { ...draftOf(a), name: `${a.name.slice(0, 73)} (copy)`, enabled: false }))) toast("Copied. The copy is off until you turn it on.");
  };
  const hour = new Date(2000, 0, 1, workspace.digestHour ?? 9).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

  return (
    <>
      <PageHeader title="Automations" actions={<Button variant="primary" icon={Plus} disabled={!spaces.length} onClick={() => setEditing({ id: null, draft: blank })}>New automation</Button>}>
        {spaces.length > 1 && all.length > 0 && <Select aria-label="Space" size="sm" value={spaceId} onChange={(e) => setSpaceId(e.target.value)}><option value="">Every space</option>{spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? <Spinner /> : error ? <div className="p-6"><ErrorNote>Automations could not be loaded. Check your connection and reload the page.</ErrorNote></div> : !all.length ? (
          <EmptyState icon={Zap} title="Let routine steps run by themselves" action={spaces.length ? (
            <ul className="space-y-2">{ideas.map((i) => <li key={i.label}><Button className="h-auto! min-h-9 w-full py-1.5 whitespace-normal!" onClick={() => setEditing({ id: null, draft: i.draft })}>{i.label}</Button></li>)}</ul>
          ) : undefined}>{spaces.length ? "Pick what should happen when a task changes. Start from one of these, or make your own." : "Create a space with a list first. Automations watch the tasks in it."}</EmptyState>
        ) : (
          <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
            {usesDates && (
              <p className="rounded-lg bg-sun-soft px-3 py-2.5 text-[13px] text-sun-ink">
                Automations about due dates only run while the scheduled job is running: keep <code className="font-mono">npm run jobs</code> open on a computer, or set up a scheduler. They start around {hour} ({workspace.timezone}), and catch up on the last two days if the job was off.
              </p>
            )}
            {groups.map((g) => (
              <section key={g.id} aria-label={g.name}>
                <h2 className="mb-2 text-[13px] font-semibold">{g.name}</h2>
                <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {g.items.map((a) => {
                    const warnings = broken(a, names);
                    if (a.trigger.type === "due" && !members.some((m) => m.id === a.createdBy)) warnings.push("The person who made it left, so it no longer runs. Duplicate it to keep it going.");
                    const edit = mayEdit(a);
                    return (
                      <li key={a.id} className="flex items-start gap-3 px-3 py-3 sm:px-4">
                        <span className="pt-0.5" title={edit ? undefined : "Only its creator or an admin can switch it"}><Switch checked={a.enabled} disabled={!edit} label={`${a.name} is ${a.enabled ? "on" : "off"}`} onChange={(enabled) => void attempt(updateAutomation(wid, a.id, { enabled }))} /></span>
                        <div className="min-w-0 flex-1">
                          {edit ? <button type="button" onClick={() => setEditing({ id: a.id, draft: draftOf(a) })} className="tap rounded text-left text-sm font-semibold wrap-anywhere hover:underline">{a.name}</button> : <p className="text-sm font-semibold wrap-anywhere">{a.name}</p>}
                          <p className="mt-0.5 text-[13px] text-ink-2 wrap-anywhere">{describe(a, names)}</p>
                          <p className="mt-0.5 text-xs text-ink-3">{a.enabled ? "On" : "Off"}. Made by {person(a.createdBy).name}.</p>
                          {warnings.length > 0 && <ul className="mt-1.5 space-y-1">{warnings.map((w) => <li key={w} className="flex items-start gap-1.5 text-[13px] text-danger"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />{w}</li>)}</ul>}
                        </div>
                        <Menu label={`Options for ${a.name}`} align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label={`Options for ${a.name}`} {...p} />}>
                          {edit && <MenuItem icon={Pencil} onSelect={() => setEditing({ id: a.id, draft: draftOf(a) })}>Edit</MenuItem>}
                          <MenuItem icon={Copy} onSelect={() => void copy(a)}>Duplicate</MenuItem>
                          {edit && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setDeleting(a)}>Delete</MenuItem></>}
                        </Menu>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            <p className="max-w-prose text-[13px] text-ink-3">Automations run right after a change, in the browser and the name of the person who made it. Those about due dates act in the name of whoever made the automation. What they write always names the automation. They skip subtasks, and one automation never sets off another. You are not notified about your own changes.</p>
          </div>
        )}
      </div>
      {editing && <Builder id={editing.id} initial={editing.draft} onClose={() => setEditing(null)} />}
      {deleting && <ConfirmDialog title={`Delete ${deleting.name}?`} confirmLabel="Delete automation" onClose={() => setDeleting(null)} onConfirm={() => deleteAutomation(wid, deleting.id)}>It stops running for everyone. What it already did stays.</ConfirmDialog>}
    </>
  );
}
