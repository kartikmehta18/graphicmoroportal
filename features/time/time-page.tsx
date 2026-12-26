"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, Clock, Download, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button, EmptyState, ErrorNote, IconButton, Spinner, Tabs } from "@/components/ui/controls";
import { ConfirmDialog, Dialog } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { deleteTime, startTimer } from "@/lib/data/time";
import { dayLabel, fromDay, minutesLabel, shiftDay, today } from "@/lib/dates";
import { openTask, setParam } from "@/lib/nav";
import type { Day, Task, TimeEntry } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { saveFile } from "../docs/files";
import { useMinute } from "./clock";
import { toCsv } from "./csv";
import { mondayOf, spent, sum, taskName, useEntries, weekDays, weekLabel } from "./entries";
import { EntryDialog } from "./entry-dialog";
import { TimerBar } from "./timer-bar";

type Dlg = { kind: "add"; day?: Day; taskId?: string | null } | { kind: "edit" | "delete"; entry: TimeEntry } | { kind: "cell"; day: Day; taskId: string | null } | { kind: "person"; id: string };
const NUM = "px-2 py-1.5 text-right tabular-nums whitespace-nowrap";
const dayHead = (d: Day) => format(fromDay(d), "EEE d");

export function TimePage() {
  const { wid, uid, tasks, lists, spaces, members, person } = useWorkspace();
  const now = useMinute();
  const tab = useSearchParams().get("tab") === "team" ? "team" : "mine";
  const thisWeek = mondayOf(today());
  const [week, setWeek] = useState<Day | null>(null);
  const monday = week ?? thisWeek;
  const days = weekDays(monday);
  const { data, loading, error } = useEntries(wid, monday, days[6]);
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const mine = data.filter((e) => e.userId === uid);
  const actions: EntryActions = { edit: (entry) => setDlg({ kind: "edit", entry }), remove: (entry) => setDlg({ kind: "delete", entry }) };
  const defaultDay = days.includes(today()) ? today() : monday;

  const exportCsv = () => {
    const rows = [...data].filter((e) => e.endedAt !== null).sort((a, b) => a.day.localeCompare(b.day) || person(a.userId).name.localeCompare(person(b.userId).name) || a.startedAt - b.startedAt).map((e) => {
      const t = e.taskId ? taskMap.get(e.taskId) : undefined;
      const p = person(e.userId);
      return [e.day, p.name, p.email, spaces.find((s) => s.id === t?.spaceId)?.name ?? "", lists.find((l) => l.id === t?.listId)?.name ?? "", e.taskId ? taskName(taskMap, e.taskId) : "", e.note, e.minutes, Math.round((e.minutes / 60) * 100) / 100];
    });
    saveFile(`time-week-of-${monday}.csv`, toCsv([["Date", "Person", "Email", "Space", "List", "Task", "Note", "Minutes", "Hours"], ...rows]), "text/csv;charset=utf-8");
  };

  return (
    <>
      <PageHeader title="Time" actions={<Button size="sm" icon={Plus} onClick={() => setDlg({ kind: "add", day: defaultDay })}>Log time</Button>}>
        <Tabs label="Whose time" value={tab} onChange={(t) => setParam("tab", t === "team" ? "team" : null, "replace")} items={[{ id: "mine", label: "My week" }, { id: "team", label: "Team" }]} />
        <div className="flex items-center">
          <IconButton icon={ChevronLeft} label="Previous week" onClick={() => setWeek(shiftDay(monday, -7))} />
          <span aria-live="polite" className="min-w-36 text-center text-[13px] font-medium tabular-nums">{weekLabel(monday)}</span>
          <IconButton icon={ChevronRight} label="Next week" onClick={() => setWeek(shiftDay(monday, 7))} />
          {monday !== thisWeek && <Button size="sm" variant="ghost" onClick={() => setWeek(null)}>This week</Button>}
        </div>
        {tab === "team" && <Button size="sm" icon={Download} className="ml-auto" disabled={!data.some((e) => e.endedAt !== null)} onClick={exportCsv}>Export CSV</Button>}
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-5 sm:px-6">
          <TimerBar />
          {error ? <ErrorNote>Time entries did not load. Check your connection, then reload.</ErrorNote>
            : loading ? <Spinner label="Loading time" />
            : tab === "mine" ? <Sheet entries={mine} days={days} now={now} tasks={taskMap} actions={actions} onCell={(taskId, day, filled) => setDlg(filled ? { kind: "cell", day, taskId } : { kind: "add", day, taskId })} onAdd={() => setDlg({ kind: "add", day: defaultDay })} />
            : <Team entries={data} days={days} now={now} onPerson={(id) => setDlg({ kind: "person", id })} ids={[...members.map((m) => m.id), ...new Set(data.map((e) => e.userId).filter((id) => !members.some((m) => m.id === id)))]} />}
        </div>
      </div>

      {dlg?.kind === "add" && <EntryDialog day={dlg.day} taskId={dlg.taskId} onClose={() => setDlg(null)} />}
      {dlg?.kind === "edit" && <EntryDialog entry={dlg.entry} onClose={() => setDlg(null)} />}
      {dlg?.kind === "delete" && (
        <ConfirmDialog title="Delete this time entry?" confirmLabel="Delete entry" onClose={() => setDlg(null)} onConfirm={() => deleteTime(wid, dlg.entry.id)}>
          {minutesLabel(spent(dlg.entry, now))} on {taskName(taskMap, dlg.entry.taskId)}, {dayLabel(dlg.entry.day)}. It can’t be undone.
        </ConfirmDialog>
      )}
      {dlg?.kind === "cell" && (
        <Dialog title={`${taskName(taskMap, dlg.taskId)}, ${dayLabel(dlg.day)}`} width="max-w-lg" onClose={() => setDlg(null)} footer={<Button size="sm" icon={Plus} onClick={() => setDlg({ kind: "add", day: dlg.day, taskId: dlg.taskId })}>Add more time</Button>}>
          <ul className="divide-y divide-line">{mine.filter((e) => e.day === dlg.day && e.taskId === dlg.taskId).map((e) => <EntryRow key={e.id} entry={e} now={now} tasks={taskMap} actions={actions} hideTask />)}</ul>
        </Dialog>
      )}
      {dlg?.kind === "person" && (
        <Dialog title={`${person(dlg.id).name}, ${weekLabel(monday)}`} width="max-w-lg" onClose={() => setDlg(null)}>
          <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">{data.filter((e) => e.userId === dlg.id).map((e) => <EntryRow key={e.id} entry={e} now={now} tasks={taskMap} showDay />)}</ul>
        </Dialog>
      )}
    </>
  );
}

interface EntryActions { edit: (e: TimeEntry) => void; remove: (e: TimeEntry) => void }
function EntryRow({ entry: e, now, tasks, actions, hideTask, showDay }: { entry: TimeEntry; now: number; tasks: Map<string, Task>; actions?: EntryActions; hideTask?: boolean; showDay?: boolean }) {
  const { wid, runningTimer } = useWorkspace();
  const running = e.endedAt === null;
  const name = taskName(tasks, e.taskId);
  const live = e.taskId && tasks.has(e.taskId);
  return (
    <li className="flex items-center gap-2 py-1.5">
      <div className="min-w-0 flex-1">
        {!hideTask && (live ? <button type="button" className="block max-w-full truncate text-left text-sm font-medium hover:underline pointer-coarse:py-1" onClick={() => openTask(e.taskId!)}>{name}</button> : <span className="block truncate text-sm font-medium text-ink-2">{name}</span>)}
        {(e.note || hideTask || showDay) && <span className="block truncate text-[13px] text-ink-3">{[showDay && dayLabel(e.day), e.note || (hideTask && "No note")].filter(Boolean).join(" · ")}</span>}
      </div>
      <span className="text-sm whitespace-nowrap tabular-nums">{running && <span className="mr-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-xs font-medium text-brand-ink">Running</span>}{minutesLabel(spent(e, now))}</span>
      {actions && (
        <span className="flex">
          {!running && <IconButton icon={Play} label={`Start a timer for ${name}`} onClick={() => void attempt(startTimer(wid, { taskId: live ? e.taskId : null, note: e.note }, runningTimer))} />}
          {!running && <IconButton icon={Pencil} label={`Edit ${minutesLabel(e.minutes)} on ${name}`} onClick={() => actions.edit(e)} />}
          <IconButton icon={Trash2} label={`Delete ${minutesLabel(spent(e, now))} on ${name}`} onClick={() => actions.remove(e)} />
        </span>
      )}
    </li>
  );
}

function Sheet({ entries, days, now, tasks, actions, onCell, onAdd }: { entries: TimeEntry[]; days: Day[]; now: number; tasks: Map<string, Task>; actions: EntryActions; onCell: (taskId: string | null, day: Day, filled: boolean) => void; onAdd: () => void }) {
  if (!entries.length) return <EmptyState icon={Clock} title="No time logged this week" action={<Button icon={Plus} onClick={onAdd}>Log time</Button>}>Start the timer when you begin something, or log time afterwards.</EmptyState>;
  const rows = [...new Set(entries.map((e) => e.taskId))].sort((a, b) => Number(!a) - Number(!b) || taskName(tasks, a).localeCompare(taskName(tasks, b)));
  const t = today();
  const at = (id: string | null, d: Day) => entries.filter((e) => e.taskId === id && e.day === d);
  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[36rem] sm:min-w-[44rem] border-collapse text-[13px]">
          <caption className="sr-only">My time this week, by task and day</caption>
          <thead><tr className="border-b border-line text-ink-3">
            <th scope="col" className="sticky left-0 z-10 w-28 bg-surface sm:w-[30%] px-3 py-2 text-left font-medium">Task</th>
            {days.map((d) => <th key={d} scope="col" aria-current={d === t ? "date" : undefined} className={cn(NUM, "font-medium", d === t && "text-brand-ink underline decoration-2 underline-offset-4")}>{dayHead(d)}</th>)}
            <th scope="col" className={cn(NUM, "pr-3 font-medium")}>Total</th>
          </tr></thead>
          <tbody>{rows.map((id) => (
            <tr key={id ?? "none"} className="border-b border-line last:border-0">
              <th scope="row" className="sticky left-0 z-10 max-w-0 truncate bg-surface px-3 py-1.5 text-left font-medium" title={taskName(tasks, id)}>{taskName(tasks, id)}</th>
              {days.map((d) => {
                const list = at(id, d);
                const m = sum(list, now);
                return <td key={d} className="p-0.5 text-right"><button type="button" aria-label={`${taskName(tasks, id)}, ${dayHead(d)}: ${list.length ? minutesLabel(m) : "nothing logged. Log time"}`} onClick={() => onCell(id, d, list.length > 0)} className={cn("group w-full rounded-md px-1.5 py-1 text-right whitespace-nowrap tabular-nums hover:bg-sunken", !list.length && "text-ink-3")}>{list.length ? minutesLabel(m) : <Plus className="ml-auto size-3.5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />}</button></td>;
              })}
              <td className={cn(NUM, "pr-3 font-medium")}>{minutesLabel(sum(entries.filter((e) => e.taskId === id), now))}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr className="border-t border-line-strong font-semibold">
            <th scope="row" className="sticky left-0 z-10 bg-surface px-3 py-2 text-left">Total</th>
            {days.map((d) => { const m = sum(entries.filter((e) => e.day === d), now); return <td key={d} className={cn(NUM, !m && "font-normal text-ink-3")}>{m ? minutesLabel(m) : "–"}</td>; })}
            <td className={cn(NUM, "pr-3")}>{minutesLabel(sum(entries, now))}</td>
          </tr></tfoot>
        </table>
      </div>
      <div>
        <h2 className="mb-1 font-display text-base font-semibold">Entries</h2>
        {[...days].reverse().map((d) => {
          const list = entries.filter((e) => e.day === d).sort((a, b) => b.startedAt - a.startedAt);
          return list.length > 0 && (
            <section key={d} aria-label={dayLabel(d)} className="border-t border-line py-2">
              <h3 className="flex justify-between text-[13px] text-ink-3"><span>{dayLabel(d) === format(fromDay(d), "EEE") ? format(fromDay(d), "EEEE") : dayLabel(d)}</span><span className="tabular-nums">{minutesLabel(sum(list, now))}</span></h3>
              <ul>{list.map((e) => <EntryRow key={e.id} entry={e} now={now} tasks={tasks} actions={actions} />)}</ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

function Team({ entries, days, now, ids, onPerson }: { entries: TimeEntry[]; days: Day[]; now: number; ids: string[]; onPerson: (id: string) => void }) {
  const { person } = useWorkspace();
  const total = (id: string) => sum(entries.filter((e) => e.userId === id), now);
  const rows = [...ids].sort((a, b) => total(b) - total(a));
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[36rem] sm:min-w-[44rem] border-collapse text-[13px]">
        <caption className="sr-only">Team time this week, by person and day</caption>
        <thead><tr className="border-b border-line text-ink-3">
          <th scope="col" className="sticky left-0 z-10 w-28 bg-surface sm:w-[30%] px-3 py-2 text-left font-medium">Person</th>
          {days.map((d) => <th key={d} scope="col" className={cn(NUM, "font-medium")}>{dayHead(d)}</th>)}
          <th scope="col" className={cn(NUM, "pr-3 font-medium")}>Total</th>
        </tr></thead>
        <tbody>{rows.map((id) => {
          const p = person(id);
          const m = total(id);
          return (
            <tr key={id} className="border-b border-line last:border-0">
              <th scope="row" className="sticky left-0 z-10 bg-surface px-3 py-1.5 text-left font-medium">
                <span className="flex items-center gap-2"><Avatar person={p} />{m ? <button type="button" className="truncate hover:underline pointer-coarse:py-1" title="See entries" onClick={() => onPerson(id)}>{p.name}</button> : <span className="truncate">{p.name}</span>}</span>
              </th>
              {days.map((d) => { const n = sum(entries.filter((e) => e.userId === id && e.day === d), now); return <td key={d} className={cn(NUM, !n && "text-ink-3")}>{n ? minutesLabel(n) : "–"}</td>; })}
              <td className={cn(NUM, "pr-3 font-medium", !m && "font-normal text-ink-3")}>{m ? minutesLabel(m) : "–"}</td>
            </tr>
          );
        })}</tbody>
        <tfoot><tr className="border-t border-line-strong font-semibold">
          <th scope="row" className="sticky left-0 z-10 bg-surface px-3 py-2 text-left">Total</th>
          {days.map((d) => { const m = sum(entries.filter((e) => e.day === d), now); return <td key={d} className={cn(NUM, !m && "font-normal text-ink-3")}>{m ? minutesLabel(m) : "–"}</td>; })}
          <td className={cn(NUM, "pr-3")}>{minutesLabel(sum(entries, now))}</td>
        </tr></tfoot>
      </table>
    </div>
  );
}
