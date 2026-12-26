import type { Goal, GoalTarget, Task } from "@/lib/types";

const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);
function targetProgress(t: GoalTarget, tasks: Task[], isDone: (t: Task) => boolean) {
  if (t.kind === "tasks") {
    const mine = tasks.filter((x) => t.listIds.includes(x.listId));
    return mine.length ? mine.filter(isDone).length / mine.length : 0;
  }
  if (t.kind === "yesno") return t.current ? 1 : 0;
  return t.target === t.start ? Number(t.current >= t.target) : clamp((t.current - t.start) / (t.target - t.start));
}
/** 0 to 1: the average of a goal's targets. */
export const goalProgress = (g: Goal, tasks: Task[], isDone: (t: Task) => boolean) =>
  g.targets?.length ? clamp(g.targets.reduce((n, t) => n + targetProgress(t, tasks, isDone), 0) / g.targets.length) : 0;
