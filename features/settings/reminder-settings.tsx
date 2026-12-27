"use client";
import { useState } from "react";
import { Button, Field, Input, Switch } from "@/components/ui/controls";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { saveUpdateReminder } from "@/lib/data/workspaces";
import { dayLabel } from "@/lib/dates";
import type { UpdateReminder } from "@/lib/types";
import { clockLabel, daysLabel, DEFAULT_REMINDER, isTime, nextReminder, WEEK } from "@/lib/update-reminder";
import { useWorkspace } from "@/lib/workspace-context";
import { Section, Setting } from "./section";

type Draft = Pick<UpdateReminder, "enabled" | "time" | "days">;
const same = (a: Draft, b: Draft) => a.enabled === b.enabled && a.time === b.time && WEEK.every((d) => a.days.includes(d.id) === b.days.includes(d.id));

/** One reminder for the whole team, unlike the rest of this page. */
export function TeamReminder() {
  const { workspace, isAdmin } = useWorkspace();
  const r = workspace.updateReminder;
  if (isAdmin) return <ReminderForm />;
  return (
    <Section title="Daily update reminder" intro="For the whole team. Only admins can change it.">
      <p className="font-medium">{r?.enabled ? `${clockLabel(r.time)}, ${daysLabel(r.days)}` : "Off"}</p>
      {r?.enabled && <p className="text-[13px] text-ink-3">Only if you haven’t posted yet. Times are in {workspace.timezone.replaceAll("_", " ")}.</p>}
    </Section>
  );
}

function ReminderForm() {
  const { wid, workspace } = useWorkspace();
  const saved: Draft = workspace.updateReminder ?? DEFAULT_REMINDER;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const v = draft ?? saved;
  const set = (patch: Partial<Draft>) => setDraft({ ...v, ...patch });
  const dirty = !!draft && !same(draft, saved);
  const okTime = isTime(v.time), okDays = v.days.length > 0;
  const next = nextReminder(workspace, openedAt);

  const save = async () => {
    setBusy(true);
    const ok = await attempt(saveUpdateReminder(wid, v).then(() => true));
    setBusy(false);
    if (ok) { setDraft(null); toast(v.enabled ? "Reminder saved" : "Reminder turned off"); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (dirty && okTime && okDays) void save(); }}>
      <Section title="Daily update reminder" intro="For the whole team. Everyone who hasn’t posted their update by this time gets a notification and an email.">
        <Setting title="Remind the team" note="People can turn off their own copy below." control={<Switch label="Remind the team to post updates" checked={v.enabled} onChange={(enabled) => set({ enabled })} />} />
        {v.enabled && (
          <div className="space-y-5 pt-2">
            <Field label="Time" error={okTime ? null : "Enter a time."} hint={`In the workspace timezone, ${workspace.timezone.replaceAll("_", " ")}. You can change it under Workspace.`}>
              {(p) => <Input {...p} type="time" className="max-w-40" value={v.time} onChange={(e) => set({ time: e.target.value })} />}
            </Field>
            <div role="group" aria-label="Days" className="space-y-1.5">
              <p className="text-[13px] font-medium text-ink-2">Days</p>
              <div className="flex flex-wrap gap-1.5">
                {WEEK.map((d) => {
                  const on = v.days.includes(d.id);
                  return (
                    <button key={d.id} type="button" aria-pressed={on} aria-label={d.name} onClick={() => set({ days: on ? v.days.filter((x) => x !== d.id) : [...v.days, d.id] })}
                      className={cn("h-9 min-w-12 rounded-lg border px-2.5 text-[13px] font-medium transition-colors", on ? "border-transparent bg-sun-soft text-sun-ink" : "border-line text-ink-3 hover:bg-sunken")}>
                      {d.short}
                    </button>
                  );
                })}
              </div>
              {!okDays && <p className="text-xs text-danger">Choose at least one day.</p>}
            </div>
          </div>
        )}
        {(dirty || busy) ? (
          <div className="flex gap-2 pt-5">
            <Button type="submit" variant="primary" busy={busy} disabled={!okTime || !okDays}>Save reminder</Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>Undo changes</Button>
          </div>
        ) : next && <p role="status" className="pt-4 text-[13px] text-ink-2">Next reminder: {dayLabel(next)} at {clockLabel(saved.time)}.</p>}
      </Section>
    </form>
  );
}
