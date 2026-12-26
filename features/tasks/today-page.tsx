"use client";
import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { query, where } from "firebase/firestore";
import { CalendarClock, CheckCheck, Plus, Sunrise } from "lucide-react";
import { PriorityPicker, StatusPicker } from "@/components/pickers";
import { PageHeader } from "@/components/shell/page-header";
import { useShell } from "@/components/shell/shell-context";
import { AvatarStack } from "@/components/ui/avatar";
import { Button, EmptyState, Select, Spinner } from "@/components/ui/controls";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { PLATFORMS, POST_STATUSES } from "@/lib/constants";
import { col, ref } from "@/lib/data/core";
import { createTask } from "@/lib/data/tasks";
import { updateId } from "@/lib/data/updates";
import { dayLabel, shiftDay, timeLabel, toDay } from "@/lib/dates";
import { useLiveDoc, useLiveQuery } from "@/lib/live";
import { openTask, useHref } from "@/lib/nav";
import type { DailyUpdate, Day, Post, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { Counts, DoneBox, DueCell } from "./views/bits";
import { firstOpen, isOverdue, useMinute, useTaskActions, useToday } from "./views/model";

const PRIMARY_LINK = "inline-flex h-8 shrink-0 items-center rounded-lg bg-brand px-3 text-[13px] font-medium text-on-brand hover:bg-brand-hover";
const card = "overflow-hidden rounded-lg border border-line bg-surface";

function MyRow({ task, day }: { task: Task; day: Day }) {
  const { tasks, lists, statusOf, statusesOf } = useWorkspace();
  const act = useTaskActions();
  const parent = task.parentId ? tasks.find((t) => t.id === task.parentId) : undefined;
  const list = lists.find((l) => l.id === task.listId)?.name;
  return (
    <li className="flex items-start gap-2.5 border-t border-line px-3 py-1.5 first:border-t-0 sm:items-center">
      <span className="flex h-7 items-center"><DoneBox done={false} title={task.title} onToggle={() => act.toggleDone(task)} /></span>
      <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
        <div className="min-w-0 flex-1 pt-0.5 sm:pt-0">
          <span className="flex min-w-0 items-center gap-2"><button type="button" onClick={() => openTask(task.id)} className="min-w-0 truncate rounded text-left hover:underline pointer-coarse:py-1">{task.title}</button><Counts task={task} subs={tasks.filter((t) => t.parentId === task.id)} /></span>
          <span className="block truncate text-xs text-ink-3">{parent ? `Part of ${parent.title} in ${list ?? "a deleted list"}` : list}</span>
        </div>
        <div className="-ml-1.5 flex items-center sm:ml-0">
          <span className="min-w-0 sm:w-32"><StatusPicker value={statusOf(task)} statuses={statusesOf(task.spaceId)} onChange={(s) => act.status(task, s)} /></span>
          <span className="sm:w-24"><DueCell task={task} overdue={isOverdue(task, day, false)} onChange={(d) => act.due(task, d)} /></span>
          <span className="sm:w-20"><PriorityPicker compact={!task.priority} value={task.priority} onChange={(p) => act.priority(task, p)} /></span>
        </div>
      </div>
    </li>
  );
}

function QuickAdd({ day }: { day: Day }) {
  const { wid, uid, lists, spaces, statusesOf } = useWorkspace();
  const [title, setTitle] = useState("");
  const [listId, setListId] = useState("");
  const list = lists.find((l) => l.id === listId) ?? lists[0];
  if (!list) return <p className="text-[13px] text-ink-3">Create a space or list from the sidebar, then add your tasks here.</p>;
  const save = async () => {
    const text = title.trim();
    if (!text) return;
    setTitle("");
    const ok = await attempt(createTask(wid, { listId: list.id, spaceId: list.spaceId, title: text, statusId: firstOpen(statusesOf(list.spaceId)).id, dueDate: day, assigneeIds: [uid] }));
    if (!ok) setTitle((now) => now || text);
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="flex flex-wrap items-center gap-2 rounded-lg border border-line-strong bg-surface p-1.5 focus-within:border-brand">
      <Plus className="ml-1.5 size-4 shrink-0 text-ink-3" aria-hidden />
      <input value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} aria-label="Add a task for today" placeholder="Add a task for today" className="h-8 min-w-40 flex-1 bg-transparent text-sm outline-none" />
      <Select aria-label="List for the new task" value={list.id} onChange={(e) => setListId(e.target.value)} size="sm" className="max-w-44 min-w-28 flex-1 sm:flex-none">
        {spaces.map((s) => <optgroup key={s.id} label={s.name}>{lists.filter((l) => l.spaceId === s.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}
      </Select>
      <Button type="submit" size="sm" variant="primary" disabled={!title.trim()}>Add</Button>
    </form>
  );
}

export function TodayPage() {
  const { wid, uid, tasks, tasksLoading, person, isDone, lists } = useWorkspace();
  const { newTask } = useShell();
  const href = useHref();
  const day = useToday();
  const now = useMinute();
  const update = useLiveDoc<DailyUpdate>(day ? `my-update/${wid}/${day}/${uid}` : null, () => ref(wid, "updates", updateId(day, uid)));
  const posts = useLiveQuery<Post>(`my-posts/${wid}/${uid}`, () => query(col(wid, "posts"), where("ownerId", "==", uid)));
  const hour = new Date(now).getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const byDue = (a: Task, b: Task) => (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9") || a.order - b.order;
  const mine = tasks.filter((t) => t.assigneeIds.includes(uid) && !isDone(t)).sort(byDue);
  const week = shiftDay(day || toDay(now), 7);
  const groups = [
    { name: "Overdue", tasks: mine.filter((t) => t.dueDate && t.dueDate < day) },
    { name: "Today", tasks: mine.filter((t) => t.dueDate === day) },
    { name: "Next 7 days", tasks: mine.filter((t) => t.dueDate && t.dueDate > day && t.dueDate <= week) },
    { name: "Later", tasks: mine.filter((t) => t.dueDate && t.dueDate > week) },
    { name: "No date", tasks: mine.filter((t) => !t.dueDate) },
  ].filter((g) => g.tasks.length);
  const waiting = tasks.filter((t) => t.createdBy === uid && t.assigneeIds.length > 0 && !t.assigneeIds.includes(uid) && isOverdue(t, day, isDone(t))).sort(byDue);
  const duePosts = posts.data.filter((p) => p.scheduledAt && (toDay(p.scheduledAt) === day || (p.scheduledAt < now && p.status !== "published"))).sort((a, b) => a.scheduledAt! - b.scheduledAt!);

  return (
    <>
      <PageHeader title={`${hello}, ${person(uid).name.split(" ")[0]}`} eyebrow={format(now, "EEEE, d MMMM yyyy")} actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => newTask({ dueDate: day, assigneeIds: [uid] })}>New task</Button>} />
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid grid-cols-1 max-w-6xl gap-x-8 gap-y-6 px-4 py-5 sm:px-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="min-w-0 space-y-5">
            {!update.loading && !update.error && !update.data && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-sun-soft px-3.5 py-2.5 text-sun-ink">
                <Sunrise className="size-5 shrink-0" aria-hidden /><p className="min-w-48 flex-1">You have not shared today’s update yet. Tell the team what you did, what is next and what is in the way.</p>
                <Link href={href("updates")} className={PRIMARY_LINK}>Write update</Link>
              </div>
            )}
            <QuickAdd day={day} />
            {tasksLoading ? <Spinner label="Loading your tasks" /> : groups.length ? groups.map((g) => (
              <section key={g.name} aria-label={g.name}>
                <h2 className={cn("mb-1.5 font-semibold", g.name === "Overdue" && "text-danger")}>{g.name} <span className="font-normal text-ink-3 tabular-nums">{g.tasks.length}</span></h2>
                <ul className={card}>{g.tasks.map((t) => <MyRow key={t.id} task={t} day={day} />)}</ul>
              </section>
            )) : <EmptyState icon={CheckCheck} title="Nothing is assigned to you">Add a task above, or open a list from the sidebar and assign yourself to something.</EmptyState>}
          </div>
          <div className="min-w-0 space-y-6">
            <section aria-label="Posts due today">
              <h2 className="mb-1.5 font-semibold">Posts due today</h2>
              {posts.error ? <p className="text-[13px] text-danger">Your posts did not load. Reload the page to try again.</p> : duePosts.length ? (
                <ul className={card}>{duePosts.map((p) => (
                  <li key={p.id} className="border-t border-line first:border-t-0">
                    <Link href={href("planner")} className="flex gap-2.5 px-3 py-2 hover:bg-canvas">
                      <CalendarClock className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden />
                      <span className="min-w-0"><span className="block truncate">{p.title}</span><span className="block text-xs text-ink-3">
                        <span className={cn(p.scheduledAt! < now && p.status !== "published" && "font-medium text-danger")}>{toDay(p.scheduledAt!) === day ? timeLabel(p.scheduledAt!) : dayLabel(toDay(p.scheduledAt!))}{p.scheduledAt! < now && p.status !== "published" && ", late"}</span>
                        {` · ${POST_STATUSES.find((s) => s.id === p.status)?.label} · ${p.platforms.map((x) => PLATFORMS.find((y) => y.id === x)?.label).join(", ")}`}
                      </span></span>
                    </Link>
                  </li>
                ))}</ul>
              ) : <p className="text-[13px] text-ink-3">No posts of yours go out today. <Link href={href("planner")} className="text-brand-ink underline underline-offset-2">Plan a post</Link></p>}
            </section>
            {waiting.length > 0 && (
              <section aria-label="Waiting on others">
                <h2 className="font-semibold">Waiting on others</h2>
                <p className="mb-1.5 text-[13px] text-ink-3">Overdue tasks you created for someone else.</p>
                <ul className={card}>{waiting.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 border-t border-line px-3 py-2 first:border-t-0">
                    <div className="min-w-0 flex-1"><button type="button" onClick={() => openTask(t.id)} className="block max-w-full truncate rounded text-left hover:underline pointer-coarse:py-1">{t.title}</button><span className="block truncate text-xs text-ink-3"><span className="text-danger">Due {dayLabel(t.dueDate!)}</span> · {lists.find((l) => l.id === t.listId)?.name}</span></div>
                    <AvatarStack people={t.assigneeIds.map(person)} />
                  </li>
                ))}</ul>
              </section>
            )}
            {update.data && <p className="text-[13px] text-ink-3">You shared today’s update at {timeLabel(update.data.createdAt)}. <Link href={href("updates")} className="text-brand-ink underline underline-offset-2">Read updates</Link></p>}
          </div>
        </div>
      </div>
    </>
  );
}
