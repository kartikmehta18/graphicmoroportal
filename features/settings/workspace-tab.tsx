"use client";
import { useMemo, useState } from "react";
import { ColorSwatches } from "@/components/shell/name-dialog";
import { Button, Field, Input, Select, Switch } from "@/components/ui/controls";
import { attempt, toast } from "@/components/ui/toast";
import { updateWorkspace } from "@/lib/data/workspaces";
import type { Workspace } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { Section, Setting } from "./section";

type Settings = Pick<Workspace, "name" | "color" | "timezone" | "digestHour" | "digestEnabled">;
const hourLabel = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? "am" : "pm"}`;
const zoneLabel = (z: string) => z.replaceAll("_", " ");

export function WorkspaceTab() {
  const { workspace, isAdmin, person } = useWorkspace();
  if (isAdmin) return <WorkspaceForm />;
  return (
    <Section title="Workspace" intro={`Only admins can change these settings. ${person(workspace.ownerId).name} owns this workspace.`}>
      <dl className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-[10rem_1fr]">
        {([["Name", workspace.name], ["Timezone", zoneLabel(workspace.timezone)], ["Daily digest", workspace.digestEnabled ? `Emailed after ${hourLabel(workspace.digestHour)}` : "Off"]] as const).map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-ink-3">{k}</dt><dd className="font-medium">{v}</dd></div>
        ))}
      </dl>
    </Section>
  );
}

function WorkspaceForm() {
  const { wid, workspace } = useWorkspace();
  // Only edited fields are kept here, so a change by another admin still shows up.
  const [draft, setDraft] = useState<Partial<Settings>>({});
  const [busy, setBusy] = useState(false);
  const v: Settings = { ...workspace, ...draft };
  const set = (patch: Partial<Settings>) => setDraft({ ...draft, ...patch });
  const zones = useMemo(() => [...new Set(["UTC", workspace.timezone, ...Intl.supportedValuesOf("timeZone")])].sort(), [workspace.timezone]);
  const name = v.name.trim();
  const dirty = (Object.keys(draft) as (keyof Settings)[]).some((k) => (k === "name" ? name : draft[k]) !== workspace[k]);

  const save = async () => {
    setBusy(true);
    const ok = await attempt(updateWorkspace(wid, { ...draft, ...(draft.name === undefined ? {} : { name }) }).then(() => true));
    setBusy(false);
    if (ok) { setDraft({}); toast("Workspace saved"); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (dirty && name) void save(); }}>
      <Section title="Workspace">
        <div className="space-y-5">
          <Field label="Name" error={name ? null : "Enter a name."}>{(p) => <Input {...p} className="max-w-md" value={v.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} />}</Field>
          <div className="space-y-2"><p className="text-[13px] font-medium text-ink-2">Color</p><ColorSwatches value={v.color} onChange={(color) => set({ color })} /></div>
          <Field label="Timezone" hint="Decides when a new day starts, and when the digest and the update reminder go out.">
            {(p) => <Select {...p} className="max-w-md" value={v.timezone} onChange={(e) => set({ timezone: e.target.value })}>{zones.map((z) => <option key={z} value={z}>{zoneLabel(z)}</option>)}</Select>}
          </Field>
        </div>
      </Section>
      <Section title="Daily digest" intro="One email a day for each person: their overdue and due tasks, and teammates who are stuck. Nothing is sent when there is nothing to say. The reminder to post an update has its own time under Notifications.">
        <Setting title="Send the digest" note="People can turn off their own copy in Notifications." control={<Switch label="Send the daily digest" checked={v.digestEnabled} onChange={(digestEnabled) => set({ digestEnabled })} />} />
        {v.digestEnabled && (
          <div className="pt-2">
            <Field label="Send after" hint={`In the workspace timezone, ${zoneLabel(v.timezone)}.`}>
              {(p) => <Select {...p} className="max-w-40" value={v.digestHour} onChange={(e) => set({ digestHour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</Select>}
            </Field>
          </div>
        )}
      </Section>
      <div className="flex gap-2 pt-6">
        <Button type="submit" variant="primary" busy={busy} disabled={!dirty || !name}>Save changes</Button>
        {dirty && <Button variant="ghost" onClick={() => setDraft({})}>Undo changes</Button>}
      </div>
    </form>
  );
}
