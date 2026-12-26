"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { orderBy, query, where } from "firebase/firestore";
import { BarChart3, ChevronRight, Plus } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { PageHeader } from "@/components/shell/page-header";
import { useShell } from "@/components/shell/shell-context";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { Button, EmptyState, ErrorNote, Select, Spinner, Tabs } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { PLATFORMS } from "@/lib/constants";
import { col } from "@/lib/data/core";
import { dateTimeLabel, dayLabel, minutesLabel, shiftDay, toDay, today } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import { openTask, useHref } from "@/lib/nav";
import type { DailyUpdate, Post, Status, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { useMinute } from "../time/clock";
import { sum, taskName, useEntries } from "../time/entries";
import { Bars, ChartCard, Columns, FlowLines, PairBars } from "./charts";
import { buckets, count, flow, hours, participation, within, type Period } from "./report-data";

type Detail = { title: string; tasks: Task[] } | { title: string; person: string };
const NOBODY = "none";
const byDue = (a: Task, b: Task) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || b.updatedAt - a.updatedAt;

export function ReportsPage() {
  const ws = useWorkspace();
  const { wid, spaces, members, person, statusOf, isDone, tasksLoading } = ws;
  const { newTask } = useShell();
  const router = useRouter();
  const href = useHref();
  const now = useMinute();
  const [period, setPeriod] = useState<Period>(30);
  const [picked, setSpace] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const spaceId = spaces.some((s) => s.id === picked) ? picked : "";
  const day = today();
  const from = shiftDay(day, 1 - period);

  const posts = useLiveQuery<Post>(`posts/${wid}`, () => col(wid, "posts"));
  const updates = useLiveQuery<DailyUpdate>(`report-updates/${wid}/${from}`, () => query(col(wid, "updates"), where("day", ">=", from), orderBy("day")));
  const time = useEntries(wid, from, day);

  const tasks = spaceId ? ws.tasks.filter((t) => t.spaceId === spaceId) : ws.tasks;
  const taskMap = new Map(ws.tasks.map((t) => [t.id, t]));
  const entries = spaceId ? time.data.filter((e) => e.taskId && taskMap.get(e.taskId)?.spaceId === spaceId) : time.data;
  const show = (title: string, list: Task[]) => setDetail({ title, tasks: [...list].sort(byDue) });
  const face = (id: string) => (id === NOBODY ? <span className="size-6 shrink-0 rounded-full border border-dashed border-line-strong" aria-hidden /> : <Avatar person={person(id)} />);
  const nameOf = (id: string) => (id === NOBODY ? "Nobody assigned" : person(id).name);
  /** Someone sharing a task counts it as theirs too. */
  const perPerson = (list: Task[]) => {
    const map = new Map<string, Task[]>();
    for (const t of list) for (const id of t.assigneeIds.length ? t.assigneeIds : [NOBODY]) map.set(id, [...(map.get(id) ?? []), t]);
    return [...map].map(([id, mine]) => ({ id, name: nameOf(id), tasks: mine, minutes: mine.reduce((n, t) => n + (t.estimateMinutes ?? 0), 0), noEstimate: mine.filter((t) => !t.estimateMinutes).length }))
      .sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name));
  };

  const open = tasks.filter((t) => !isDone(t));
  const overdue = open.filter((t) => t.dueDate && t.dueDate < day);
  const finishedIn = (a: string, b: string) => tasks.filter((t) => isDone(t) && within(t.completedAt, a, b));
  const finished = finishedIn(from, day);
  const before = finishedIn(shiftDay(from, -period), shiftDay(from, -1)).length;

  const groups = new Map<string, { status: Status; tasks: Task[] }>();
  for (const s of spaceId ? spaces.filter((x) => x.id === spaceId) : spaces) for (const st of s.statuses) if (st.kind !== "done" && !groups.has(st.name.toLowerCase())) groups.set(st.name.toLowerCase(), { status: st, tasks: [] });
  for (const t of open) {
    const status = statusOf(t);
    const k = status.name.toLowerCase();
    if (!groups.has(k)) groups.set(k, { status, tasks: [] });
    groups.get(k)!.tasks.push(t);
  }
  const statuses = [...groups.values()].sort((a, b) => Number(a.status.kind === "active") - Number(b.status.kind === "active"));
  const late = perPerson(overdue);
  const load = perPerson(open);
  const slots = buckets(from, day, period).map((b) => ({ ...b, tasks: finished.filter((t) => within(t.completedAt, b.from, b.to)) }));
  const points = flow(tasks, isDone, from, day);
  const end = points[points.length - 1];
  const people = participation(members, updates.data, from, day);

  const published = posts.data.filter((p) => p.status === "published" && within(p.publishedAt, from, day));
  const waiting = posts.data.filter((p) => p.status === "scheduled" && p.scheduledAt).sort((a, b) => a.scheduledAt! - b.scheduledAt!);
  const missed = now ? waiting.filter((p) => p.scheduledAt! < now) : [];
  const coming = waiting.filter((p) => p.scheduledAt! >= now && toDay(p.scheduledAt!) <= shiftDay(day, period));
  const platforms = PLATFORMS.map((p) => ({ ...p, out: published.filter((x) => x.platforms.includes(p.id)).length, next: coming.filter((x) => x.platforms.includes(p.id)).length })).filter((p) => p.out || p.next);

  const total = sum(entries, now);
  const tracked = [...new Set(entries.map((e) => e.userId))].map((id) => ({ id, name: person(id).name, minutes: sum(entries.filter((e) => e.userId === id), now) })).filter((p) => p.minutes).sort((a, b) => b.minutes - a.minutes);

  const span = `the last ${period} days`;
  const everywhere = spaceId ? " Covers the whole workspace, not only this space." : "";
  const loading = tasksLoading || posts.loading || updates.loading || time.loading;
  const failed = posts.error || updates.error || time.error;
  const blank = !ws.tasks.length && !posts.data.length && !updates.data.length && !time.data.length;
  const share = (n: number) => `${Math.round((n / Math.max(1, open.length)) * 100)}% of open work`;

  return (
    <>
      <PageHeader title="Reports">
        <Tabs label="Period" value={String(period)} onChange={(v) => setPeriod(Number(v) as Period)} items={[{ id: "7", label: "7 days" }, { id: "30", label: "30 days" }, { id: "90", label: "90 days" }]} />
        <Select aria-label="Space" value={spaceId} onChange={(e) => setSpace(e.target.value)} size="sm" className="max-w-52">
          <option value="">All spaces</option>
          {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tasksLoading || (loading && blank) ? <Spinner label="Adding up the numbers" /> : blank && !failed ? (
          <EmptyState icon={BarChart3} title="Nothing to report yet" action={<Button variant="primary" icon={Plus} onClick={() => newTask()}>Add a task</Button>}>Reports fill in as the team adds tasks, posts daily updates, plans posts and tracks time. Adding a few tasks is a good start.</EmptyState>
        ) : (
          <div className={cn("mx-auto max-w-6xl space-y-4 px-4 py-5 transition-opacity sm:px-6", loading && "opacity-60")} aria-busy={loading}>
            {failed && <ErrorNote>Some numbers did not load, so parts of this page are incomplete. Check your connection, then reload.</ErrorNote>}
            <dl className="grid grid-cols-2 divide-line rounded-xl border border-line bg-surface lg:grid-cols-4 lg:divide-x">
              <Figure label="Open now" value={String(open.length)} note={count(open.filter((t) => !t.assigneeIds.length).length, "task") + " without an owner"} action="See open tasks" onSelect={open.length ? () => show("Open tasks", open) : undefined} />
              <Figure label="Overdue now" value={String(overdue.length)} danger={overdue.length > 0} note={overdue.length ? `Oldest was due ${dayLabel([...overdue].sort(byDue)[0].dueDate!)}` : "Nothing is late"} action="See overdue tasks" onSelect={overdue.length ? () => show("Overdue tasks", overdue) : undefined} />
              <Figure label={`Finished in ${span}`} value={String(finished.length)} note={`${before} in the ${period} days before`} action="See finished tasks" onSelect={finished.length ? () => show(`Finished in ${span}`, finished) : undefined} />
              <Figure label={`Time tracked in ${span}`} value={minutesLabel(total)} note={tracked.length ? `By ${count(tracked.length, "person", "people")}` : "No one has logged time"} action="Open timesheet" onSelect={() => router.push(href("time?tab=team"))} />
            </dl>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <ChartCard title="Open work by status" note="Where unfinished tasks are right now." empty={!open.length && "No open tasks. Everything is finished."}
                table={{ head: ["Status", "Open tasks", "Share"], rows: statuses.map((s) => [s.status.name, s.tasks.length, `${Math.round((s.tasks.length / Math.max(1, open.length)) * 100)}%`]) }}>
                <Bars rows={statuses.map((s) => ({ id: s.status.name, label: s.status.name, before: <StatusDot status={s.status} />, value: s.tasks.length, text: String(s.tasks.length), detail: share(s.tasks.length), onSelect: () => show(`${s.status.name}: open tasks`, s.tasks) }))} />
              </ChartCard>
              <ChartCard title="Overdue by person" note="Unfinished tasks past their due date." empty={!overdue.length && "Nothing is overdue."}
                table={{ head: ["Person", "Overdue tasks"], rows: late.map((p) => [p.name, p.tasks.length]) }}>
                <Bars tone="danger" rows={late.map((p) => ({ id: p.id, label: p.name, before: face(p.id), value: p.tasks.length, text: String(p.tasks.length), detail: `Oldest was due ${dayLabel([...p.tasks].sort(byDue)[0].dueDate!)}`, onSelect: () => show(`${p.name}: overdue tasks`, p.tasks) }))} />
              </ChartCard>
              <ChartCard wide title="Workload per person" note="Open tasks and the hours estimated for them. A shared task counts for everyone on it." empty={!open.length && "No open tasks, so nobody has work waiting."}
                table={{ head: ["Person", "Open tasks", "Estimated hours", "Without an estimate"], rows: load.map((p) => [p.name, p.tasks.length, hours(p.minutes), p.noEstimate]) }}>
                <PairBars heads={["Open tasks", "Estimated hours"]} rows={load.map((p) => ({ id: p.id, label: p.name, before: face(p.id), values: [p.tasks.length, p.minutes], texts: [String(p.tasks.length), `${hours(p.minutes)}h`], detail: `${count(p.tasks.length, "open task")}, ${minutesLabel(p.minutes)} estimated. ${p.noEstimate ? `${p.noEstimate} without an estimate.` : "All have estimates."}`, onSelect: () => show(`${p.name}: open tasks`, p.tasks) }))} />
              </ChartCard>
              <ChartCard title={period === 7 ? "Finished per day" : "Finished per week"} note={period === 7 ? "Tasks moved to a done status." : "Tasks moved to a done status. Weeks start on Monday."} empty={!finished.length && `No tasks were finished in ${span}.`}
                table={{ head: [period === 7 ? "Day" : "Week", "Finished tasks"], rows: slots.map((b) => [b.long, b.tasks.length]) }}>
                <Columns unit={(n) => `${n} finished`} items={slots.map((b) => ({ id: b.from, label: b.label, long: b.long, value: b.tasks.length, onSelect: () => show(`Finished ${b.long}`, b.tasks) }))} />
              </ChartCard>
              <ChartCard title="Created and finished" note={`Running totals over ${span}. If created pulls ahead, work is piling up.`} empty={!end.created && !end.finished && `No tasks were created or finished in ${span}.`}
                table={{ head: ["Day", "Created", "Finished", "Created so far", "Finished so far"], rows: [...points].reverse().map((p) => [p.label, p.createdToday, p.finishedToday, p.created, p.finished]) }}>
                <FlowLines points={points} />
              </ChartCard>
              <ChartCard title="Daily updates" note={`Weekdays each person posted an update. Today counts once posted.${everywhere}`}
                empty={!updates.data.length && <>No updates were posted in {span}. <Link href={href("updates")} className="font-medium text-brand-ink underline underline-offset-2">Write today’s update</Link></>}
                table={{ head: ["Person", "Days posted", "Weekdays"], rows: people.map((p) => [p.member.name, p.posted, p.days]) }}>
                <Bars max={1} rows={people.map((p) => ({ id: p.member.id, label: p.member.name, before: <Avatar person={p.member} />, value: p.days ? p.posted / p.days : 0, text: p.days ? `${p.posted} of ${p.days}` : "New", detail: p.days ? `Posted on ${Math.round((p.posted / p.days) * 100)}% of weekdays` : "No full weekday since joining", onSelect: () => router.push(href("updates")) }))} />
              </ChartCard>
              <ChartCard title="Time tracked" note={`Hours per person in ${span}.${spaceId ? " Only time logged on this space’s tasks." : ""}`}
                empty={!tracked.length && <>No time was logged in {span}. <Link href={href("time")} className="font-medium text-brand-ink underline underline-offset-2">Start a timer</Link></>}
                table={{ head: ["Person", "Time", "Hours"], rows: tracked.map((p) => [p.name, minutesLabel(p.minutes), hours(p.minutes)]) }}>
                <Bars rows={tracked.map((p) => ({ id: p.id, label: p.name, before: face(p.id), value: p.minutes, text: `${hours(p.minutes)}h`, detail: `${minutesLabel(p.minutes)}, ${Math.round((p.minutes / Math.max(1, total)) * 100)}% of the total`, onSelect: () => setDetail({ title: `${p.name}: time in ${span}`, person: p.id }) }))} />
              </ChartCard>
              <ChartCard wide title="Posts" note={`Published in ${span} and scheduled for the next ${period}. A post for several platforms counts on each.${everywhere}`}
                empty={!published.length && !coming.length && !missed.length && <>Nothing published or scheduled around now. <Link href={href("planner")} className="font-medium text-brand-ink underline underline-offset-2">Plan a post</Link></>}
                table={{ head: ["Platform", "Published", "Coming up"], rows: platforms.map((p) => [p.label, p.out, p.next]) }}>
                {missed.length > 0 && <p className="mb-3 rounded-lg bg-sun-soft px-3 py-2 text-[13px] text-sun-ink">{count(missed.length, "scheduled post is", "scheduled posts are")} past the planned time and not marked as published. <Link href={href("planner")} className="font-medium underline underline-offset-2">Open the planner</Link></p>}
                {platforms.length > 0 && <PairBars first="Platform" heads={["Published", "Coming up"]} rows={platforms.map((p) => ({ id: p.id, label: p.label, values: [p.out, p.next], texts: [String(p.out), String(p.next)], detail: `${p.out} published, ${p.next} coming up`, onSelect: () => router.push(href("planner")) }))} />}
                {coming.length > 0 && (
                  <div className="mt-3 border-t border-line pt-3">
                    <h3 className="mb-1 text-[13px] font-medium text-ink-2">Next to go out</h3>
                    <ul>{coming.slice(0, 3).map((p) => <li key={p.id}><Link href={href(`planner?post=${p.id}`)} className="flex items-center justify-between gap-3 rounded-md px-1.5 py-1 text-[13px] hover:bg-sunken"><span className="truncate">{p.title || "Untitled post"}</span><span className="shrink-0 text-ink-3">{dateTimeLabel(p.scheduledAt!)}</span></Link></li>)}</ul>
                  </div>
                )}
              </ChartCard>
            </div>
            <p className="text-xs text-ink-3">Subtasks count as tasks here. Deleted tasks are left out.</p>
          </div>
        )}
      </div>

      {detail && "tasks" in detail && <TaskList title={detail.title} tasks={detail.tasks} onClose={() => setDetail(null)} />}
      {detail && "person" in detail && (
        <Dialog title={detail.title} onClose={() => setDetail(null)}>
          <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto text-sm">
            {[...new Set(entries.filter((e) => e.userId === detail.person).map((e) => e.taskId))].map((id) => ({ id, minutes: sum(entries.filter((e) => e.userId === detail.person && e.taskId === id), now) })).sort((a, b) => b.minutes - a.minutes)
              .map((r) => <li key={r.id ?? NOBODY} className="flex justify-between gap-3 py-2">{r.id && taskMap.has(r.id) ? <button type="button" className="truncate text-left hover:underline pointer-coarse:py-1" onClick={() => { setDetail(null); openTask(r.id!); }}>{taskName(taskMap, r.id)}</button> : <span className="truncate text-ink-2">{taskName(taskMap, r.id)}</span>}<span className="shrink-0 tabular-nums">{minutesLabel(r.minutes)}</span></li>)}
          </ul>
        </Dialog>
      )}
    </>
  );
}

function Figure({ label, value, note, action, danger, onSelect }: { label: string; value: string; note: string; action: string; danger?: boolean; onSelect?: () => void }) {
  return (
    <div className="min-w-0 p-4">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd>
        <span className={cn("block text-2xl font-semibold", danger && "text-danger")}>{value}</span>
        <span className="block text-xs text-ink-3">{note}</span>
        {onSelect && <button type="button" onClick={onSelect} className="tap mt-1 inline-flex items-center text-left text-[13px] font-medium text-brand-ink hover:underline">{action}<ChevronRight className="size-3.5" aria-hidden /></button>}
      </dd>
    </div>
  );
}

function TaskList({ title, tasks, onClose }: { title: string; tasks: Task[]; onClose: () => void }) {
  const { lists, person, statusOf, isDone } = useWorkspace();
  const day = today();
  return (
    <Dialog title={title} width="max-w-xl" onClose={onClose}>
      <p className="mb-1 text-[13px] text-ink-3">{count(tasks.length, "task")}</p>
      <ul className="-mx-2 max-h-[60vh] overflow-y-auto">
        {tasks.map((t) => {
          const late = !!t.dueDate && t.dueDate < day && !isDone(t);
          return (
            <li key={t.id}>
              <button type="button" onClick={() => { onClose(); openTask(t.id); }} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-sunken">
                <StatusDot status={statusOf(t)} /><span className="sr-only">{statusOf(t).name}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm">{t.title}</span><span className="block truncate text-xs text-ink-3">{lists.find((l) => l.id === t.listId)?.name ?? "No list"}{t.completedAt ? ` · finished ${dayLabel(toDay(t.completedAt))}` : ""}</span></span>
                {t.dueDate && !isDone(t) && <span className={cn("shrink-0 text-xs", late ? "font-medium text-danger" : "text-ink-3")}>{late ? "Overdue, " : "Due "}{dayLabel(t.dueDate)}</span>}
                {t.assigneeIds.length > 0 && <AvatarStack people={t.assigneeIds.map(person)} />}
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
