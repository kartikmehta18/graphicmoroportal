"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { DatePicker, PeoplePicker } from "@/components/pickers";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { Button, IconButton } from "@/components/ui/controls";
import { Markdown } from "@/components/ui/markdown";
import { ConfirmDialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { deleteGoal, removeTarget, updateGoal, type GoalDoc, type GoalInput, type GoalUpdate } from "@/lib/data/goals";
import { dateTimeLabel, daysBetween } from "@/lib/dates";
import { setParam, useHref } from "@/lib/nav";
import type { Day, GoalTarget } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { GoalLink, HowItWorks, ProgressBar, StateBadge } from "./goal-bits";
import { DATES_CROSSED, GoalDialog, ReportDialog, TargetDialog } from "./goal-dialogs";
import { amount, countTasks, goalProgress, goalState, percent, startOf, targetProgress, timeUsed } from "./progress";

type Open = { kind: "goal" | "add" | "delete" } | { kind: "edit" | "report" | "remove"; id: string } | null;
const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);

export function GoalDetail({ goal, day }: { goal: GoalDoc; day: Day }) {
  const { wid, uid, isAdmin, tasks, isDone, person } = useWorkspace();
  const [open, setOpen] = useState<Open>(null);
  const progress = goalProgress(goal, tasks, isDone);
  const used = timeUsed(goal, day);
  const state = goalState(goal, progress, day);
  const target = open && "id" in open ? goal.targets.find((t) => t.id === open.id) : undefined;
  const close = () => setOpen(null);
  const save = (patch: Partial<GoalInput>) => {
    const next = { ...goal, ...patch };
    if (next.startDate && next.dueDate && next.dueDate < next.startDate) return toast(DATES_CROSSED, { tone: "error" });
    void attempt(updateGoal(wid, goal.id, patch));
  };
  const archive = async (archived: boolean) => {
    if (await attempt(updateGoal(wid, goal.id, { archived }).then(() => true))) toast(archived ? "Goal archived" : "Goal restored", { action: { label: "Undo", run: () => void attempt(updateGoal(wid, goal.id, { archived: !archived })) } });
  };
  const left = goal.dueDate ? daysBetween(day, goal.dueDate) : null;
  const pace = left === null ? "Set a due date to compare it with the calendar."
    : left < 0 ? `The due date was ${days(-left)} ago.`
    : day < startOf(goal) ? `It starts in ${days(daysBetween(day, startOf(goal)))}.`
    : `${percent(used ?? 0)}% of the time has passed, ${left ? `${days(left)} left` : "due today"}.`;
  const history = (goal.history ?? []).flatMap((h) => { const t = goal.targets.find((x) => x.id === h.targetId); return t ? [{ h, t }] : []; });

  return (
    <>
      <PageHeader eyebrow={<GoalLink id={null} className="hover:text-ink hover:underline">Goals</GoalLink>} title={<><span aria-hidden className="mr-2 inline-block size-2.5 rounded-full" style={{ background: goal.color }} />{goal.name}</>} actions={<>
        <Button icon={Pencil} onClick={() => setOpen({ kind: "goal" })}>Edit</Button>
        <Menu label="Goal options" align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label="Goal options" {...p} />}>
          <MenuItem icon={goal.archived ? ArchiveRestore : Archive} onSelect={() => archive(!goal.archived)}>{goal.archived ? "Restore goal" : "Archive goal"}</MenuItem>
          {(isAdmin || goal.createdBy === uid) && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setOpen({ kind: "delete" })}>Delete goal</MenuItem></>}
        </Menu>
      </>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-7 p-4 sm:p-6">
          {goal.archived && <div className="flex flex-wrap items-center gap-3 rounded-lg bg-sun-soft px-3 py-2 text-[13px] text-sun-ink"><span className="flex-1">This goal is archived.</span><Button size="sm" onClick={() => archive(false)}>Restore</Button></div>}
          <section aria-label="Progress" className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-display text-3xl font-semibold tabular-nums">{percent(progress)}%</span>
              <StateBadge state={state} />
              <span className="text-[13px] text-ink-2">{pace}</span>
            </div>
            <ProgressBar label="Goal progress" value={progress} used={used} />
            <div className="-ml-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-ink-3">
              <Fact label="Owners">
                <PeoplePicker label="Owners" value={goal.ownerIds} onToggle={(id) => save({ ownerIds: goal.ownerIds.includes(id) ? goal.ownerIds.filter((x) => x !== id) : [...goal.ownerIds, id] })}>
                  {goal.ownerIds.length ? <><AvatarStack people={goal.ownerIds.map(person)} />{goal.ownerIds.length === 1 && <span className="truncate">{person(goal.ownerIds[0]).name}</span>}</> : <span className="text-ink-3">Choose</span>}
                </PeoplePicker>
              </Fact>
              <Fact label="Start"><DatePicker label="Start date" value={goal.startDate} onChange={(startDate) => save({ startDate })} /></Fact>
              <Fact label="Due"><DatePicker value={goal.dueDate} overdue={left !== null && left < 0 && state !== "done"} onChange={(dueDate) => save({ dueDate })} /></Fact>
            </div>
          </section>
          {goal.description && <Markdown text={goal.description} className="text-ink-2" />}
          <section aria-label="Targets" className="space-y-3">
            <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">Targets</h2><Button size="sm" icon={Plus} disabled={goal.targets.length >= 50} onClick={() => setOpen({ kind: "add" })}>Add target</Button></div>
            {goal.targets.length ? (
              <ul className="overflow-hidden rounded-xl border border-line bg-surface">
                {goal.targets.map((t) => <TargetRow key={t.id} t={t} onOpen={(kind) => setOpen({ kind, id: t.id })} />)}
              </ul>
            ) : <p className="text-sm text-ink-2">Add a target to say how you’ll know this goal is reached. Until then it stays at 0%.</p>}
          </section>
          {history.length > 0 && <History items={history} />}
          <HowItWorks />
        </div>
      </div>
      {open?.kind === "goal" && <GoalDialog goal={goal} onClose={close} />}
      {open?.kind === "add" && <TargetDialog goal={goal} onClose={close} />}
      {open?.kind === "edit" && target && <TargetDialog goal={goal} target={target} onClose={close} />}
      {open?.kind === "report" && target && <ReportDialog goal={goal} target={target} onClose={close} />}
      {open?.kind === "remove" && target && <ConfirmDialog title="Remove this target?" confirmLabel="Remove target" onClose={close} onConfirm={() => removeTarget(wid, goal.id, target.id)}>“{target.name}” and its updates are deleted for everyone, and the goal’s progress is worked out without it.</ConfirmDialog>}
      {open?.kind === "delete" && (
        <ConfirmDialog title="Delete this goal?" confirmLabel="Delete goal" onClose={close} onConfirm={async () => { await deleteGoal(wid, goal.id); setParam("goal", null, "replace"); toast("Goal deleted"); }}>
          “{goal.name}” with its targets and updates is deleted for everyone. Tasks are not touched. To keep it, archive it instead.
        </ConfirmDialog>
      )}
    </>
  );
}
const Fact = ({ label, children }: { label: string; children: ReactNode }) => <span className="flex min-w-0 items-center gap-0.5 pl-1.5">{label}{children}</span>;

function TargetRow({ t, onOpen }: { t: GoalTarget; onOpen: (kind: "edit" | "report" | "remove") => void }) {
  const { tasks, isDone, lists } = useWorkspace();
  const href = useHref();
  const value = targetProgress(t, tasks, isDone);
  const from = t.listIds.flatMap((id) => lists.find((l) => l.id === id) ?? []);
  const count = countTasks(t, tasks, isDone);
  return (
    <li className="space-y-2 border-b border-line px-4 py-3 last:border-0">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium wrap-anywhere">{t.name}</p>
          <p className="text-[13px] text-ink-3 wrap-anywhere">
            {t.kind === "yesno" ? (t.current ? "Done" : "Not yet")
              : t.kind !== "tasks" ? <><span className="font-medium text-ink-2">{amount(t, t.current)}</span>{t.start === t.target ? `, has to stay at ${amount(t, t.target)}` : `, from ${amount(t, t.start)} to ${amount(t, t.target)}`}</>
              : !from.length ? "Its lists were deleted. Edit the target to pick others."
              : <><span className="font-medium text-ink-2">{count.done} of {count.total} tasks finished</span> in {from.map((l, i) => <span key={l.id}>{i > 0 && ", "}<Link href={href(`l/${l.id}`)} className="underline underline-offset-2 hover:text-ink">{l.name}</Link></span>)}</>}
          </p>
        </div>
        {t.kind !== "tasks" && <Button size="sm" onClick={() => onOpen("report")} aria-label={`Update ${t.name}`}>Update</Button>}
        <Menu label={`Options for ${t.name}`} align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label={`Options for ${t.name}`} {...p} />}>
          <MenuItem icon={Pencil} onSelect={() => onOpen("edit")}>Edit target</MenuItem>
          <MenuItem icon={Trash2} danger onSelect={() => onOpen("remove")}>Remove target</MenuItem>
        </Menu>
      </div>
      <div className="flex items-center gap-3"><ProgressBar label={`Progress of ${t.name}`} value={value} className="h-1.5! flex-1" /><span className="w-9 text-right text-[13px] tabular-nums">{percent(value)}%</span></div>
    </li>
  );
}

function History({ items }: { items: { h: GoalUpdate; t: GoalTarget }[] }) {
  const { person } = useWorkspace();
  const [all, setAll] = useState(false);
  const say = (t: GoalTarget, n: number) => (t.kind === "yesno" ? (n ? "done" : "not yet") : amount(t, n));
  return (
    <section aria-label="Updates" className="space-y-2">
      <h2 className="text-[15px] font-semibold">Updates</h2>
      <ul className="space-y-3">
        {(all ? items : items.slice(0, 8)).map(({ h, t }) => (
          <li key={h.id} className="flex gap-2.5 text-[13px]">
            <Avatar person={person(h.by)} />
            <div className="min-w-0 flex-1 wrap-anywhere">
              <p className="text-ink-2"><span className="font-medium text-ink">{person(h.by).name}</span> {h.from === h.to ? <>kept {t.name} at {say(t, h.to)}</> : <>changed {t.name} from {say(t, h.from)} to <span className="font-medium text-ink">{say(t, h.to)}</span></>} <span className="whitespace-nowrap text-ink-3">{dateTimeLabel(h.at)}</span></p>
              {h.note && <p className="mt-0.5">{h.note}</p>}
            </div>
          </li>
        ))}
      </ul>
      {!all && items.length > 8 && <Button size="sm" variant="ghost" onClick={() => setAll(true)}>Show all {items.length} updates</Button>}
    </section>
  );
}
