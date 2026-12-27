"use client";
import { useState, useSyncExternalStore } from "react";
import { Send } from "lucide-react";
import { Button, ErrorNote, Field, Input, Switch } from "@/components/ui/controls";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { saveUpdateReminder, testUpdateReminder } from "@/lib/data/workspaces";
import { dayLabel } from "@/lib/dates";
import type { UpdateReminder } from "@/lib/types";
import { clockLabel, daysLabel, DEFAULT_REMINDER, isOverToday, isTime, nextReminder, reminderDue, sentToday, WEEK } from "@/lib/update-reminder";
import { useWorkspace } from "@/lib/workspace-context";
import { Section, Setting } from "./section";

const minute = () => Math.floor(Date.now() / 60_000) * 60_000;
const everyFewSeconds = (run: () => void) => { const t = setInterval(run, 5000); return () => clearInterval(t); };
const same = (a: UpdateReminder, b: UpdateReminder) => a.enabled === b.enabled && a.time === b.time && WEEK.every((d) => a.days.includes(d.id) === b.days.includes(d.id));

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
  const saved: UpdateReminder = workspace.updateReminder ?? DEFAULT_REMINDER;
  const [draft, setDraft] = useState<UpdateReminder | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const now = useSyncExternalStore(everyFewSeconds, minute, minute);
  const v = draft ?? saved;
  const set = (patch: Partial<UpdateReminder>) => setDraft({ ...v, ...patch });
  const dirty = !!draft && !same(draft, saved);
  const okTime = isTime(v.time), okDays = v.days.length > 0;
  const next = nextReminder(workspace, now);
  const sent = sentToday(workspace, now);
  const today = sent === null ? (reminderDue(workspace, now) ? "Today’s reminder is going out now." : null)
    : sent ? `Today’s reminder went to ${sent} ${sent === 1 ? "person" : "people"}.` : "Everyone had already posted today, so nobody was reminded.";
  // The same time does not go out twice on one day.
  const sendsNow = dirty && okTime && isOverToday(v, workspace.timezone, now) && sentToday({ ...workspace, updateReminder: v }, now) === null;

  const save = async () => {
    setBusy(true);
    const ok = await attempt(saveUpdateReminder(wid, v).then(() => true));
    setBusy(false);
    if (ok) { setDraft(null); toast(v.enabled ? "Reminder saved" : "Reminder turned off"); }
  };
  const test = async () => {
    setTesting(true);
    const r = await attempt(testUpdateReminder(wid));
    setTesting(false);
    if (!r) return;
    setProblems([r.email && `Email: ${r.email}`, r.notification && `Notification: ${r.notification}`].filter((x): x is string => !!x));
    if (!r.email || !r.notification) toast(!r.email && !r.notification ? "Test sent. Check your email and your notifications." : !r.email ? "Test email sent" : "Test notification sent");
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
        {sendsNow && <p role="status" className="pt-4 text-[13px] text-ink-2">This time is already over today. When you save, today’s reminder goes out within a minute.</p>}
        {(dirty || busy) ? (
          <div className="flex gap-2 pt-5">
            <Button type="submit" variant="primary" busy={busy} disabled={!okTime || !okDays}>Save reminder</Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>Undo changes</Button>
          </div>
        ) : next && (
          <>
            <p role="status" className="pt-4 text-[13px] text-ink-2">{today && <>{today} </>}Next reminder: {dayLabel(next)} at {clockLabel(saved.time)}.</p>
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button icon={Send} busy={testing} onClick={test}>Send me a test</Button>
              <p className="text-[13px] text-ink-3">Only to you, even if you already posted.</p>
            </div>
            {problems.length > 0 && <div className="mt-3 space-y-2">{problems.map((p) => <ErrorNote key={p}>{p}</ErrorNote>)}</div>}
          </>
        )}
      </Section>
    </form>
  );
}
