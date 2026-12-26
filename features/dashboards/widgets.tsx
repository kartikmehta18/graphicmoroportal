"use client";
import type { ComponentType } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { orderBy, query, where } from "firebase/firestore";
import { StatusDot } from "@/components/pickers";
import { Avatar } from "@/components/ui/avatar";
import { Markdown, plainText } from "@/components/ui/markdown";
import { cn } from "@/lib/cn";
import { col } from "@/lib/data/core";
import { dateTimeLabel, dayLabel, minutesLabel, shiftDay } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import { openTask, useHref } from "@/lib/nav";
import type { DailyUpdate, Goal, Post, Status, Task, WidgetType } from "@/lib/types";
import { useWorkspace, type WorkspaceState } from "@/lib/workspace-context";
import { goalProgress, percent } from "../goals/progress";
import { useNow } from "../planner/post-helpers";
import { Bars, Columns, PairBars } from "../reports/charts";
import { buckets, count, hours, within, type Period } from "../reports/report-data";
import { useMinute } from "../time/clock";
import { sum, taskName, useEntries } from "../time/entries";
import { hasBlocker } from "../updates/helpers";
import { filterTasks, ids, missingPart, NOBODY, num, SHOWS, sortTasks, str, usesDays, VIEWER, type Config } from "./model";
import { TaskRows, WidgetCard, type WidgetProps } from "./widget-card";

const LINK = "font-medium text-brand-ink underline underline-offset-2";

/** One line that says which tasks are included: "Overdue, Marketing, assigned to you". Leaves out what the title already says. */
function describe(c: Config, ws: WorkspaceState, title: string | null = null) {
  const show = str(c, "show");
  const days = num(c, "days", 7);
  const p = str(c, "person");
  const place = str(c, "listId") ? ws.lists.find((l) => l.id === c.listId)?.name : str(c, "spaceId") ? ws.spaces.find((s) => s.id === c.spaceId)?.name : "all spaces";
  const label = title === null ? "" : usesDays(show) ? `${show === "soon" ? "Due" : "Finished"} in ${days} days` : (SHOWS.find((s) => s.id === show)?.label ?? "");
  const what = title?.toLowerCase().includes(label.toLowerCase()) ? "" : label;
  const text = [what, place, p === VIEWER ? "assigned to you" : p === NOBODY ? "without an owner" : p ? ws.person(p).name : "", str(c, "priority") && `${c.priority} priority`, str(c, "tag") && `#${c.tag}`].filter(Boolean).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
const usePicked = (c: Config, day: string) => {
  const ws = useWorkspace();
  return { ws, tasks: filterTasks(ws.tasks, c, day, ws.uid, ws.isDone) };
};
const oldestDue = (list: Task[]) => list.reduce<string | null>((d, t) => (t.dueDate && (!d || t.dueDate < d) ? t.dueDate : d), null);

function NumberWidget({ widget, tools, day, show }: WidgetProps) {
  const c = widget.config;
  const { ws, tasks } = usePicked(c, day);
  const late = str(c, "show") === "overdue" && tasks.length > 0;
  return (
    <WidgetCard widget={widget} tools={tools} note={describe(c, ws, widget.title)} missing={missingPart(c, ws)} loading={ws.tasksLoading}>
      <button type="button" disabled={!tasks.length} onClick={() => show(widget.title, tasks)} aria-label={`${count(tasks.length, "task")}. ${widget.title}`} className="-mx-1.5 rounded-lg px-1.5 text-left enabled:hover:bg-sunken">
        <span className={cn("text-3xl leading-tight font-semibold", late && "text-danger")}>{tasks.length}</span>
        <span className="ml-2 text-xs text-ink-3">{late ? `oldest was due ${dayLabel(oldestDue(tasks)!)}` : tasks.length === 1 ? "task" : "tasks"}</span>
      </button>
    </WidgetCard>
  );
}

const MAX_LISTED = 50;
function TasksWidget({ widget, tools, day, show }: WidgetProps) {
  const c = widget.config;
  const { ws, tasks } = usePicked(c, day);
  const sorted = sortTasks(tasks, str(c, "sort"));
  return (
    <WidgetCard widget={widget} tools={tools} note={`${describe(c, ws, widget.title)}: ${tasks.length}`} missing={missingPart(c, ws)} loading={ws.tasksLoading} empty={!tasks.length && "No tasks match right now."}>
      <TaskRows tasks={sorted.slice(0, MAX_LISTED)} day={day} />
      {sorted.length > MAX_LISTED && <button type="button" className={cn("mt-1 text-[13px]", LINK)} onClick={() => show(widget.title, sorted)}>Show all {sorted.length}</button>}
    </WidgetCard>
  );
}

function StatusWidget({ widget, tools, day, show }: WidgetProps) {
  const c = widget.config;
  const withDone = c.done === true;
  const { ws, tasks } = usePicked({ ...c, show: withDone ? "all" : "open" }, day);
  // Spaces have their own statuses, so the ones with the same name are counted together.
  const groups = new Map<string, { status: Status; tasks: Task[] }>();
  const add = (s: Status) => { const k = s.name.toLowerCase(); if (!groups.has(k)) groups.set(k, { status: s, tasks: [] }); return groups.get(k)!; };
  ws.spaces.filter((s) => !str(c, "spaceId") || s.id === c.spaceId).forEach((s) => s.statuses.filter((x) => withDone || x.kind !== "done").forEach(add));
  tasks.forEach((t) => add(ws.statusOf(t)).tasks.push(t));
  const order = { open: 0, active: 1, done: 2 };
  const rows = [...groups.values()].sort((a, b) => order[a.status.kind] - order[b.status.kind]);
  const share = (n: number) => `${Math.round((n / Math.max(1, tasks.length)) * 100)}%`;
  return (
    <WidgetCard widget={widget} tools={tools} note={describe(c, ws)} missing={missingPart(c, ws)} loading={ws.tasksLoading} empty={!tasks.length && (withDone ? "No tasks here yet." : "No open tasks here.")}
      table={{ head: ["Status", "Tasks", "Share"], rows: rows.map((r) => [r.status.name, r.tasks.length, share(r.tasks.length)]) }}>
      <Bars rows={rows.map((r) => ({ id: r.status.name, label: r.status.name, before: <StatusDot status={r.status} />, value: r.tasks.length, text: String(r.tasks.length), detail: `${share(r.tasks.length)} of ${count(tasks.length, "task")}`, onSelect: () => show(`${widget.title}: ${r.status.name}`, r.tasks) }))} />
    </WidgetCard>
  );
}

const face = (ws: WorkspaceState, id: string) => (id === NOBODY ? <span className="size-6 shrink-0 rounded-full border border-dashed border-line-strong" aria-hidden /> : <Avatar person={ws.person(id)} />);
function WorkloadWidget({ widget, tools, day, show }: WidgetProps) {
  const c = widget.config;
  const { ws, tasks } = usePicked({ ...c, show: "open" }, day);
  const map = new Map<string, Task[]>();
  for (const t of tasks) for (const id of t.assigneeIds.length ? t.assigneeIds : [NOBODY]) map.set(id, [...(map.get(id) ?? []), t]);
  const rows = [...map].map(([id, mine]) => ({ id, name: id === NOBODY ? "Nobody assigned" : ws.person(id).name, tasks: mine, minutes: mine.reduce((n, t) => n + (t.estimateMinutes ?? 0), 0) })).sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name));
  return (
    <WidgetCard widget={widget} tools={tools} note={`${describe(c, ws)}. Shared tasks count for everyone on them.`} missing={missingPart(c, ws)} loading={ws.tasksLoading} empty={!tasks.length && "No open tasks, so nobody has work waiting."}
      table={{ head: ["Person", "Open tasks", "Estimated hours"], rows: rows.map((r) => [r.name, r.tasks.length, hours(r.minutes)]) }}>
      <PairBars heads={["Open tasks", "Estimated hours"]} rows={rows.map((r) => ({ id: r.id, label: r.name, before: face(ws, r.id), values: [r.tasks.length, r.minutes], texts: [String(r.tasks.length), `${hours(r.minutes)}h`], detail: `${count(r.tasks.length, "open task")}, ${minutesLabel(r.minutes)} estimated`, onSelect: () => show(`${r.name}: open tasks`, r.tasks) }))} />
    </WidgetCard>
  );
}

function CompletedWidget({ widget, tools, day, show }: WidgetProps) {
  const c = widget.config;
  const days = num(c, "days", 30);
  const { ws, tasks } = usePicked({ ...c, show: "done", days }, day);
  const period: Period = days <= 7 ? 7 : days <= 30 ? 30 : 90;
  const slots = buckets(shiftDay(day, 1 - days), day, period).map((b) => ({ ...b, tasks: tasks.filter((t) => within(t.completedAt, b.from, b.to)) }));
  return (
    <WidgetCard widget={widget} tools={tools} note={`${describe(c, ws)}, last ${days} days: ${tasks.length}`} missing={missingPart(c, ws)} loading={ws.tasksLoading} empty={!tasks.length && `Nothing was finished in the last ${days} days.`}
      table={{ head: [period === 7 ? "Day" : "Week", "Finished tasks"], rows: slots.map((b) => [b.long, b.tasks.length]) }}>
      <Columns unit={(n) => `${n} finished`} items={slots.map((b) => ({ id: b.from, label: b.label, long: b.long, value: b.tasks.length, onSelect: () => show(`Finished ${b.long}`, b.tasks) }))} />
    </WidgetCard>
  );
}

function GoalsWidget({ widget, tools, day }: WidgetProps) {
  const ws = useWorkspace();
  const href = useHref();
  const picked = ids(widget.config, "goalIds");
  const { data, loading, error } = useLiveQuery<Goal>(`goals/${ws.wid}/${ws.uid}`, () => col(ws.wid, "goals"));
  const goals = (picked.length ? data.filter((g) => picked.includes(g.id)) : data.filter((g) => !g.archived)).sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.name.localeCompare(b.name));
  const gone = picked.length - goals.length;
  return (
    <WidgetCard widget={widget} tools={tools} note={picked.length ? `${count(goals.length, "goal")} picked` : "All active goals"} loading={loading} failed={!!error}
      missing={picked.length > 0 && !goals.length ? "The goals this used were deleted." : null}
      empty={!goals.length && <>No goals yet. <Link href={href("goals")} className={LINK}>Set the first one</Link></>}>
      <ul className="space-y-2.5">
        {goals.map((g) => {
          const pct = percent(goalProgress({ targets: g.targets ?? [] }, ws.tasks, ws.isDone));
          const late = pct < 100 && !!g.dueDate && g.dueDate < day;
          return (
            <li key={g.id}>
              <Link href={href(`goals?goal=${g.id}`)} className="-mx-1.5 block rounded-lg px-1.5 py-1 hover:bg-sunken">
                <span className="flex items-baseline justify-between gap-3 text-[13px]"><span className="truncate">{g.name}{g.archived && <span className="text-ink-3"> (archived)</span>}</span><span className="shrink-0 font-medium tabular-nums">{pct}%</span></span>
                <span className="mt-1 block h-2 overflow-hidden rounded-full bg-sunken" aria-hidden><span className="block h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></span>
                <span className={cn("mt-1 block text-xs", late ? "font-medium text-danger" : "text-ink-3")}>{g.dueDate ? `${late ? "Overdue, was due" : "Due"} ${dayLabel(g.dueDate)}` : "No end date"}{g.ownerIds?.length ? `, ${g.ownerIds.map((id) => ws.person(id).name).join(", ")}` : ""}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {gone > 0 && <p className="mt-2 text-xs text-ink-3">{count(gone, "picked goal was", "picked goals were")} deleted.</p>}
    </WidgetCard>
  );
}

function UpdatesWidget({ widget, tools, day }: WidgetProps) {
  const c = widget.config;
  const ws = useWorkspace();
  const href = useHref();
  const from = shiftDay(day, -13);
  const { data, loading, error } = useLiveQuery<DailyUpdate>(`dash-updates/${ws.wid}/${from}`, () => query(col(ws.wid, "updates"), where("day", ">=", from), orderBy("day")));
  const who = str(c, "person") === VIEWER ? ws.uid : str(c, "person");
  const list = data.filter((u) => !who || u.authorId === who).sort((a, b) => b.day.localeCompare(a.day) || b.createdAt - a.createdAt).slice(0, num(c, "limit", 5));
  return (
    <WidgetCard widget={widget} tools={tools} note={who ? `From ${who === ws.uid ? "you" : ws.person(who).name}` : "From everyone, last 14 days"} loading={loading} failed={!!error} missing={missingPart(c, ws)}
      empty={!list.length && <>No updates in the last 14 days. <Link href={href("updates")} className={LINK}>Write today’s</Link></>}>
      <ul className="divide-y divide-line">
        {list.map((u) => {
          const author = ws.person(u.authorId);
          const lines = [["Done", u.done], ["Today", u.today]].filter(([, t]) => t.trim());
          return (
            <li key={u.id} className="flex gap-2.5 py-2 first:pt-0">
              <Avatar person={author} />
              <div className="min-w-0 flex-1 text-[13px]">
                <p className="flex justify-between gap-2"><span className="truncate font-medium">{author.name}</span><span className="shrink-0 text-xs text-ink-3">{dayLabel(u.day)}</span></p>
                {lines.map(([label, t]) => <p key={label} className="line-clamp-2 text-ink-2"><span className="text-ink-3">{label}:</span> {plainText(t)}</p>)}
                {hasBlocker(u.blockers) && <p className="line-clamp-2 font-medium text-danger">Blocked: {plainText(u.blockers)}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </WidgetCard>
  );
}

function PostsWidget({ widget, tools }: WidgetProps) {
  const c = widget.config;
  const ws = useWorkspace();
  const href = useHref();
  const now = useNow();
  const days = num(c, "days", 14);
  const { data, loading, error } = useLiveQuery<Post>(`posts/${ws.wid}/${ws.uid}`, () => col(ws.wid, "posts"));
  const who = str(c, "person") === VIEWER ? ws.uid : str(c, "person");
  const list = data.filter((p) => p.status === "scheduled" && p.scheduledAt && p.scheduledAt < now + days * 86_400_000 && (!who || p.ownerId === who)).sort((a, b) => a.scheduledAt! - b.scheduledAt!);
  return (
    <WidgetCard widget={widget} tools={tools} note={`Next ${days} days${who ? `, ${who === ws.uid ? "yours" : ws.person(who).name}` : ""}: ${list.length}`} loading={loading} failed={!!error} missing={missingPart(c, ws)}
      empty={!list.length && <>Nothing scheduled for the next {days} days. <Link href={href("planner")} className={LINK}>Plan a post</Link></>}>
      <ul className="-mx-2">
        {list.map((p) => (
          <li key={p.id}>
            <Link href={href(`planner?post=${p.id}`)} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] hover:bg-sunken">
              <Avatar person={ws.person(p.ownerId)} />
              <span className="min-w-0 flex-1 truncate">{p.title || "Untitled post"}</span>
              <span className={cn("shrink-0 text-xs", p.scheduledAt! < now ? "font-medium text-danger" : "text-ink-3")}>{p.scheduledAt! < now && "Waiting since "}{dateTimeLabel(p.scheduledAt!)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </WidgetCard>
  );
}

function TimeWidget({ widget, tools, day }: WidgetProps) {
  const c = widget.config;
  const ws = useWorkspace();
  const href = useHref();
  const router = useRouter();
  const now = useMinute();
  const days = num(c, "days", 7);
  const by = str(c, "by") || "person";
  const { data, loading, error } = useEntries(ws.wid, shiftDay(day, 1 - days), day);
  const byId = new Map(ws.tasks.map((t) => [t.id, t]));
  const who = str(c, "person") === VIEWER ? ws.uid : str(c, "person");
  const spaceOf = (id: string | null) => (id ? (byId.get(id)?.spaceId ?? "") : "");
  const entries = data.filter((e) => (!who || e.userId === who) && (!str(c, "spaceId") || spaceOf(e.taskId) === c.spaceId));
  const groups = new Map<string, typeof entries>();
  for (const e of entries) { const k = by === "person" ? e.userId : by === "space" ? spaceOf(e.taskId) : (e.taskId ?? ""); groups.set(k, [...(groups.get(k) ?? []), e]); }
  const total = sum(entries, now);
  const rows = [...groups].map(([id, list]) => ({
    id: id || NOBODY, minutes: sum(list, now),
    label: by === "person" ? ws.person(id).name : by === "space" ? (ws.spaces.find((s) => s.id === id)?.name ?? "No space") : taskName(byId, id || null),
    open: by === "task" && byId.has(id) ? () => openTask(id) : () => router.push(href(by === "person" && id !== ws.uid ? "time?tab=team" : "time")),
  })).filter((r) => r.minutes).sort((a, b) => b.minutes - a.minutes);
  const share = (n: number) => `${Math.round((n / Math.max(1, total)) * 100)}% of the total`;
  return (
    <WidgetCard widget={widget} tools={tools} note={`${describe({ ...c, listId: "" }, ws).replace("assigned to you", "you")}, last ${days} days: ${minutesLabel(total)}`} loading={loading} failed={!!error} missing={missingPart(c, ws)}
      empty={!rows.length && <>No time logged in the last {days} days. <Link href={href("time")} className={LINK}>Start a timer</Link></>}
      table={{ head: [by === "person" ? "Person" : by === "space" ? "Space" : "Task", "Time", "Hours"], rows: rows.map((r) => [r.label, minutesLabel(r.minutes), hours(r.minutes)]) }}>
      <Bars rows={rows.map((r) => ({ id: r.id, label: r.label, before: by === "person" ? face(ws, r.id) : undefined, value: r.minutes, text: `${hours(r.minutes)}h`, detail: `${minutesLabel(r.minutes)}, ${share(r.minutes)}`, onSelect: r.open }))} />
    </WidgetCard>
  );
}

function NoteWidget({ widget, tools, setConfig }: WidgetProps) {
  const text = str(widget.config, "text");
  const toggle = (line: number) => setConfig({ text: text.split("\n").map((l, i) => (i !== line ? l : /\[[xX]\]/.test(l) ? l.replace(/\[[xX]\]/, "[ ]") : l.replace("[ ]", "[x]"))).join("\n") });
  return <WidgetCard widget={widget} tools={tools} empty={!text.trim() && "This note is empty. Choose Edit, then open its settings to write something."}><Markdown text={text} className="text-[13px] [&>:first-child]:mt-0" onToggle={toggle} /></WidgetCard>;
}

export const BODIES: Record<WidgetType, ComponentType<WidgetProps>> = {
  number: NumberWidget, tasks: TasksWidget, status: StatusWidget, workload: WorkloadWidget, completed: CompletedWidget,
  goals: GoalsWidget, updates: UpdatesWidget, posts: PostsWidget, time: TimeWidget, note: NoteWidget,
};
