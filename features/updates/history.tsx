"use client";
import { useRouter } from "next/navigation";
import { format, isWeekend } from "date-fns";
import { Check, CheckCheck, MessageSquare, TriangleAlert } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button, EmptyState, ErrorNote, Spinner } from "@/components/ui/controls";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { openDm } from "@/lib/data/chat";
import { daysBetween, fromDay, shiftDay, toDay } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import { useHref } from "@/lib/nav";
import type { DailyUpdate, Day, Member } from "@/lib/types";
import { recent, useWorkspace } from "@/lib/workspace-context";
import { hasBlocker, longDay, shortDay, streak } from "./helpers";
import { BlockerText, LinkedTasks, UpdateCard } from "./update-card";

const LOOKBACK = 45;
function useRecentUpdates(now: Day) {
  const { wid, uid } = useWorkspace();
  const from = shiftDay(now, -LOOKBACK);
  const q = useLiveQuery<DailyUpdate>(`updates/${wid}/${uid}/since/${from}`, () => recent(wid, "updates", from));
  // recent() stops at 500 documents, so the oldest day it returned may be incomplete.
  const oldest = q.data.length >= 500 ? shiftDay(q.data[q.data.length - 1].day, 1) : from;
  return { ...q, oldest };
}
const LoadError = () => <ErrorNote>Updates could not be loaded. Check your connection and reload the page.</ErrorNote>;

export function HistoryView({ now, personId, openDay }: { now: Day; personId: string | null; openDay: (d: Day) => void }) {
  const { members, uid } = useWorkspace();
  const { data, loading, error, oldest } = useRecentUpdates(now);
  if (loading) return <Spinner />;
  if (error) return <LoadError />;
  const days = Array.from({ length: 14 }, (_, i) => shiftDay(now, i - 13));
  const people = personId ? members.filter((m) => m.id === personId) : members;
  const byKey = new Map(data.map((u) => [u.id, u]));
  const theirs = personId ? data.filter((u) => u.authorId === personId && u.day >= days[0]) : [];
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full border-collapse text-[13px]">
            <caption className="sr-only">Who posted an update on each of the last 14 days</caption>
            <thead>
              <tr className="border-b border-line text-xs text-ink-3">
                <th scope="col" className="px-3 py-2 text-left font-medium">Person</th>
                {days.map((d, i) => (
                  <th key={d} scope="col" className={cn("min-w-8 px-0 py-2 text-center font-medium", i < 7 ? "hidden md:table-cell" : i < 9 && "hidden sm:table-cell", isWeekend(fromDay(d)) && "bg-canvas", d === now && "text-brand-ink")}>
                    <span className="sr-only">{longDay(d)}</span><span aria-hidden className="block leading-tight">{format(fromDay(d), "EEEEE")}<br />{format(fromDay(d), "d")}</span>
                  </th>
                ))}
                <th scope="col" className="px-2 py-2 text-right font-medium sm:px-3">Streak</th>
              </tr>
            </thead>
            <tbody>{people.map((m) => <PersonRow key={m.id} person={m} me={m.id === uid} days={days} byKey={byKey} data={data} now={now} oldest={oldest} openDay={openDay} />)}</tbody>
          </table>
        </div>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
          <span className="inline-flex items-center gap-1"><Check className="size-3.5 text-brand" aria-hidden /> posted</span>
          <span className="inline-flex items-center gap-1"><TriangleAlert className="size-3.5 text-danger" aria-hidden /> posted with a blocker</span>
          <span>– nothing posted</span>
          <span>A streak counts updates in a row. Skipping a weekend does not break it.</span>
        </p>
      </div>
      {personId && (
        <div className="max-w-3xl space-y-3">
          {theirs.map((u) => <UpdateCard key={u.id} update={u} byDay actions={<Button size="sm" variant="ghost" onClick={() => openDay(u.day)}>See the whole team</Button>} />)}
          {!theirs.length && <EmptyState title="No updates in the last two weeks">Go to the Day view to ask for one.</EmptyState>}
        </div>
      )}
    </div>
  );
}

function PersonRow({ person, me, days, byKey, data, now, oldest, openDay }: { person: Member; me: boolean; days: Day[]; byKey: Map<string, DailyUpdate>; data: DailyUpdate[]; now: Day; oldest: Day; openDay: (d: Day) => void }) {
  const run = streak(new Set(data.filter((u) => u.authorId === person.id).map((u) => u.day)), now, oldest);
  return (
    <tr className="border-b border-line last:border-0">
      <th scope="row" className="w-full max-w-0 min-w-20 px-3 py-1.5 text-left font-normal"><span className="flex items-center gap-2"><Avatar person={person} /><span className="truncate">{person.name}{me && " (you)"}</span></span></th>
      {days.map((d, i) => {
        const u = byKey.get(`${d}_${person.id}`);
        const blocked = !!u && hasBlocker(u.blockers);
        const before = person.joinedAt > 0 && d < toDay(person.joinedAt);
        const what = u ? (blocked ? "posted with a blocker" : "posted") : before ? "not on the team yet" : d === now ? "nothing yet" : "nothing posted";
        const label = `${person.name}, ${longDay(d)}: ${what}`;
        const Icon = blocked ? TriangleAlert : Check;
        return (
          <td key={d} className={cn("px-0.5 text-center", i < 7 ? "hidden md:table-cell" : i < 9 && "hidden sm:table-cell", isWeekend(fromDay(d)) && "bg-canvas")}>
            {u ? (
              <button type="button" aria-label={`${label}. Open this day`} title={label} onClick={() => openDay(d)} className={cn("mx-auto flex size-7 items-center justify-center rounded-md hover:ring-1", blocked ? "bg-danger-soft text-danger ring-danger" : "bg-brand-soft text-brand-ink ring-brand")}><Icon className="size-3.5" aria-hidden /></button>
            ) : <span title={label} className="flex size-7 w-full items-center justify-center text-ink-3"><span className="sr-only">{what}</span><span aria-hidden>{before ? "" : "–"}</span></span>}
          </td>
        );
      })}
      <td className="px-2 text-right sm:px-3 whitespace-nowrap tabular-nums">{run.days ? <>{run.days}{run.more && "+"}<span className="max-sm:sr-only"> {run.days === 1 ? "day" : "days"}</span></> : <span className="text-ink-3">None</span>}</td>
    </tr>
  );
}

/** A blocker counts as open until its author posts a newer update without one. */
export function BlockersView({ now, personId, openDay }: { now: Day; personId: string | null; openDay: (d: Day) => void }) {
  const { wid, uid, person, members, channels } = useWorkspace();
  const { data, loading, error } = useRecentUpdates(now);
  const router = useRouter();
  const href = useHref();
  if (loading) return <Spinner />;
  if (error) return <LoadError />;
  const open = (personId ? members.filter((m) => m.id === personId) : members).flatMap((m) => {
    const theirs = data.filter((u) => u.authorId === m.id); // newest first
    if (!theirs.length || !hasBlocker(theirs[0].blockers)) return [];
    const cleared = theirs.findIndex((u) => !hasBlocker(u.blockers));
    return [{ latest: theirs[0], since: theirs[cleared < 0 ? theirs.length - 1 : cleared - 1].day }];
  }).sort((a, b) => a.since.localeCompare(b.since));
  const message = async (id: string) => {
    const cid = await attempt(openDm(wid, id, channels), "The conversation could not be opened. Try again.");
    if (cid) router.push(href(`chat/${cid}`));
  };
  if (!open.length) return <EmptyState icon={CheckCheck} title="Nobody is blocked right now">When someone fills in Blockers in their update, it stays listed here until they post a newer update without one.</EmptyState>;
  return (
    <div className="max-w-3xl space-y-3">
      <p className="text-[13px] text-ink-3">A blocker stays here until its author posts a newer update without one. Longest waiting first.</p>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {open.map(({ latest: u, since }) => {
          const waited = daysBetween(since, now);
          return (
            <li key={u.id} className="space-y-2.5 p-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <Avatar person={person(u.authorId)} size="md" />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-semibold">{person(u.authorId).name}{u.authorId === uid && " (you)"}</h3>
                  <p className="text-xs text-ink-3">{waited ? `Blocked since ${shortDay(since)}, ${waited} ${waited === 1 ? "day" : "days"} ago` : "Blocked today"}</p>
                </div>
                {u.authorId !== uid && members.some((m) => m.id === u.authorId) && <Button size="sm" icon={MessageSquare} onClick={() => message(u.authorId)}>Message</Button>}
                <Button size="sm" variant="ghost" onClick={() => openDay(u.day)}>Open update</Button>
              </div>
              <BlockerText text={u.blockers} />
              <LinkedTasks ids={u.taskIds} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
