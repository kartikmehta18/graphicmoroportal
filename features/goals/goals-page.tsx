"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, SearchX, Target } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { AvatarStack } from "@/components/ui/avatar";
import { Button, EmptyState, ErrorNote, Spinner, Tabs } from "@/components/ui/controls";
import { useToday } from "@/features/tasks/views/model";
import { col } from "@/lib/data/core";
import type { GoalDoc } from "@/lib/data/goals";
import { dayLabel } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import { setParam } from "@/lib/nav";
import { useWorkspace } from "@/lib/workspace-context";
import { GoalLink, HowItWorks, ProgressBar, StateBadge } from "./goal-bits";
import { GoalDetail } from "./goal-detail";
import { GoalDialog } from "./goal-dialogs";
import { goalProgress, goalState, percent, timeUsed } from "./progress";

export function GoalsPage() {
  const { wid, uid, tasks, isDone, tasksLoading, person } = useWorkspace();
  const goalId = useSearchParams().get("goal");
  const day = useToday();
  const { data: goals, loading, error } = useLiveQuery<GoalDoc>(`goals/${wid}/${uid}`, () => col(wid, "goals"));
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [creating, setCreating] = useState(false);
  const busy = loading || tasksLoading || !day;

  if (goalId && !busy && !error) {
    const goal = goals.find((g) => g.id === goalId);
    if (goal) return <GoalDetail key={goal.id} goal={goal} day={day} />;
    return (
      <>
        <PageHeader title="Goal not found" eyebrow={<GoalLink id={null} className="hover:text-ink hover:underline">Goals</GoalLink>} />
        <EmptyState icon={SearchX} title="This goal is not here" action={<Button variant="primary" onClick={() => setParam("goal", null)}>See all goals</Button>}>It was deleted, or the link is wrong.</EmptyState>
      </>
    );
  }
  const add = <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>New goal</Button>;
  const archived = goals.filter((g) => g.archived);
  const shown = goals.filter((g) => g.archived === (tab === "archived")).sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.createdAt - b.createdAt);
  return (
    <>
      <PageHeader title="Goals" actions={add}>
        <Tabs label="Which goals" value={tab} onChange={setTab} items={[{ id: "active", label: "Active" }, { id: "archived", label: archived.length ? `Archived (${archived.length})` : "Archived" }]} />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {busy ? <Spinner /> : error ? <div className="p-6"><ErrorNote>Goals could not be loaded. Check your connection and reload the page.</ErrorNote></div> : !shown.length ? (
          tab === "archived" ? <EmptyState title="Nothing archived">Archive a goal to take it off the main page without deleting it.</EmptyState>
            : <EmptyState icon={Target} title="Decide what you are working toward" action={add}>A goal has one or more targets: a number, an amount of money, a yes or no, or tasks to finish. You’ll see whether each goal keeps pace with its dates.</EmptyState>
        ) : (
          <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
            <ul className="overflow-hidden rounded-xl border border-line bg-surface">
              {shown.map((g) => {
                const progress = goalProgress(g, tasks, isDone);
                return (
                  <li key={g.id} className="border-b border-line last:border-0">
                    <GoalLink id={g.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2 px-4 py-3.5 -outline-offset-2 hover:bg-sunken md:grid-cols-[minmax(0,1fr)_12rem_7rem_5rem]">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: g.color }} />
                        <span className="min-w-0"><span className="block truncate font-medium">{g.name}</span><span className="block truncate text-[13px] text-ink-3">{g.targets.length === 1 ? "1 target" : g.targets.length ? `${g.targets.length} targets` : "No targets yet"}{g.dueDate && `, due ${dayLabel(g.dueDate)}`}</span></span>
                      </span>
                      <span className="order-last col-span-2 flex items-center gap-3 md:order-none md:col-span-1"><ProgressBar label={`Progress of ${g.name}`} value={progress} used={timeUsed(g, day)} className="flex-1" /><span className="w-9 text-right text-[13px] tabular-nums">{percent(progress)}%</span></span>
                      <span className="justify-self-end md:justify-self-start"><StateBadge state={goalState(g, progress, day)} /></span>
                      <span className="hidden justify-end md:flex"><AvatarStack people={g.ownerIds.map(person)} /></span>
                    </GoalLink>
                  </li>
                );
              })}
            </ul>
            <HowItWorks />
          </div>
        )}
      </div>
      {creating && <GoalDialog onClose={() => setCreating(false)} onCreated={(id) => setParam("goal", id)} />}
    </>
  );
}
