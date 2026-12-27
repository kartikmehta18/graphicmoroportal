"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { query, where } from "firebase/firestore";
import { BellRing, CalendarCheck, ChevronLeft, ChevronRight, Hash, Lock, PencilLine, Send, Sunrise, Trash2 } from "lucide-react";
import { DatePicker } from "@/components/pickers";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button, EmptyState, ErrorNote, IconButton, Select, Spinner, Tabs } from "@/components/ui/controls";
import { ConfirmDialog, Menu, MenuItem, MenuLabel } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { sendMessage } from "@/lib/data/chat";
import { col } from "@/lib/data/core";
import { notify } from "@/lib/data/notifications";
import { deleteDailyUpdate, updateId } from "@/lib/data/updates";
import { shiftDay } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import { setParam, useHref } from "@/lib/nav";
import { clockLabel, daysLabel } from "@/lib/update-reminder";
import type { Channel, DailyUpdate, Day, Member } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { draftKey, hasBlocker, longDay, updateAsMessage, useStored, useToday, writeStored } from "./helpers";
import { BlockersView, HistoryView } from "./history";
import { UpdateCard } from "./update-card";
import { toInput, UpdateForm } from "./update-form";

type View = "day" | "history" | "blockers";
const VIEWS: { id: View; label: string }[] = [{ id: "day", label: "Day" }, { id: "history", label: "History" }, { id: "blockers", label: "Blockers" }];

export function UpdatesPage() {
  const { members } = useWorkspace();
  const params = useSearchParams();
  const now = useToday();
  const [personId, setPersonId] = useState<string | null>(null);
  const view = VIEWS.find((v) => v.id === params.get("view"))?.id ?? "day";
  const asked = params.get("day");
  const day = asked && /^\d{4}-(0\d|1[0-2])-([0-2]\d|3[01])$/.test(asked) ? asked : now;

  const goToDay = (d: Day | null) => setParam("day", !d || d === now ? null : d, "replace");
  const openDay = (d: Day) => { setParam("view", null); goToDay(d); };
  const setView = (v: View) => setParam("view", v === "day" ? null : v, "replace");

  return (
    <>
      <PageHeader title="Daily updates">
        <Tabs label="View" value={view} onChange={setView} items={VIEWS} />
        {view === "day" ? (
          <div className="flex items-center">
            <IconButton icon={ChevronLeft} label="Previous day" onClick={() => goToDay(shiftDay(day, -1))} />
            <DatePicker label="Day" value={day} onChange={goToDay} />
            <IconButton icon={ChevronRight} label="Next day" disabled={day >= now} onClick={() => goToDay(shiftDay(day, 1))} />
            {day !== now && <Button size="sm" variant="ghost" onClick={() => goToDay(null)}>Back to today</Button>}
          </div>
        ) : (
          <Select aria-label="Person" size="sm" className="max-w-52" value={personId ?? ""} onChange={(e) => setPersonId(e.target.value || null)}>
            <option value="">Everyone</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        )}
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl p-4 sm:p-6">
          {view === "day" && <DayView day={day} now={now} goToDay={goToDay} />}
          {view === "history" && <HistoryView now={now} personId={personId} openDay={openDay} />}
          {view === "blockers" && <BlockersView now={now} personId={personId} openDay={openDay} />}
        </div>
      </div>
    </>
  );
}

function DayView({ day, now, goToDay }: { day: Day; now: Day; goToDay: (d: Day | null) => void }) {
  const { wid, uid, members } = useWorkspace();
  const from = shiftDay(day, -21); // far enough back to find my previous update after a holiday
  const { data, loading, error } = useLiveQuery<DailyUpdate>(`updates/${wid}/${uid}/${from}/${day}`, () => query(col(wid, "updates"), where("day", ">=", from), where("day", "<=", day)));
  const editing = useStored(draftKey(wid, uid, day)) !== null;
  const yesterday = shiftDay(now, -1);
  const lateDraft = useStored(draftKey(wid, uid, yesterday)) !== null;

  if (day > now) return <EmptyState icon={Sunrise} title={`${longDay(day)} has not started`} action={<Button variant="primary" onClick={() => goToDay(null)}>Go to today</Button>}>Updates can be written for today and for days that have passed.</EmptyState>;
  if (error) return <ErrorNote>Updates for this day could not be loaded. Check your connection and reload the page.</ErrorNote>;
  if (loading) return <Spinner />;

  const posted = data.filter((u) => u.day === day);
  const saved = posted.find((u) => u.authorId === uid) ?? null;
  const previous = data.filter((u) => u.authorId === uid && u.day < day).sort((a, b) => b.day.localeCompare(a.day))[0] ?? null;
  const others = posted.filter((u) => u.authorId !== uid)
    .sort((a, b) => Number(hasBlocker(b.blockers)) - Number(hasBlocker(a.blockers)) || b.createdAt - a.createdAt);
  const missing = members.filter((m) => !posted.some((u) => u.authorId === m.id));

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold">{longDay(day)}</h2>
        {day === now && lateDraft && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-sun-soft px-3 py-2 text-[13px] text-sun-ink">
            You have an unposted draft for yesterday.
            <button type="button" className="font-semibold underline underline-offset-2" onClick={() => goToDay(yesterday)}>Open it</button>
          </p>
        )}
        {!saved || editing
          ? <UpdateForm key={day} day={day} isToday={day === now} saved={saved} previous={previous} />
          : <UpdateCard update={saved} actions={<MyActions key={saved.id} update={saved} />} />}
        {others.map((u) => <UpdateCard key={u.id} update={u} />)}
        {!others.length && members.length > 1 && <p className="py-4 text-center text-sm text-ink-3">{day === now ? "Teammates’ updates show up here as they post them." : "No teammate posted an update for this day."}</p>}
      </div>
      <StillToPost key={day} day={day} now={now} missing={missing} total={members.length} />
    </div>
  );
}

function MyActions({ update }: { update: DailyUpdate }) {
  const { wid, uid } = useWorkspace();
  const [confirm, setConfirm] = useState(false);
  const edit = () => writeStored(draftKey(wid, uid, update.day), JSON.stringify(toInput(update)));
  return (
    <>
      <ShareMenu update={update} />
      <IconButton icon={PencilLine} label="Edit your update" onClick={edit} />
      <IconButton icon={Trash2} label="Delete your update" onClick={() => setConfirm(true)} />
      {confirm && (
        <ConfirmDialog title="Delete this update?" confirmLabel="Delete update" onClose={() => setConfirm(false)} onConfirm={() => deleteDailyUpdate(wid, updateId(update.day, uid))}>
          Your update for {longDay(update.day)} and its reactions will be removed for everyone.
        </ConfirmDialog>
      )}
    </>
  );
}
function ShareMenu({ update }: { update: DailyUpdate }) {
  const { wid, channels } = useWorkspace();
  const router = useRouter();
  const href = useHref();
  const [busy, setBusy] = useState(false);
  const options = channels.filter((c) => c.type === "channel");
  const share = async (c: Channel) => {
    setBusy(true);
    const ok = await attempt(sendMessage(wid, c, updateAsMessage(update), []).then(() => true), `Your update was not shared in #${c.name}. Try again.`);
    setBusy(false);
    if (ok) toast(`Shared in #${c.name}`, { action: { label: "Open", run: () => router.push(href(`chat/${c.id}`)) } });
  };
  return (
    <Menu label="Share to a channel" align="end" className="w-60" trigger={(p) => <Button size="sm" icon={Send} busy={busy} {...p}>Share</Button>}>
      <MenuLabel>Post a copy in</MenuLabel>
      {options.map((c) => <MenuItem key={c.id} icon={c.private ? Lock : Hash} onSelect={() => share(c)}>{c.name}</MenuItem>)}
      {!options.length && <p className="px-2.5 pb-2 text-[13px] text-ink-3">There is no channel yet. Create one in Chat first.</p>}
    </Menu>
  );
}

function StillToPost({ day, now, missing, total }: { day: Day; now: Day; missing: Member[]; total: number }) {
  const { uid, workspace, isAdmin } = useWorkspace();
  const href = useHref();
  const reminder = workspace.updateReminder?.enabled ? workspace.updateReminder : null;
  const askable = missing.filter((m) => m.id !== uid);
  return (
    <aside aria-label="Still to post" className="lg:sticky lg:top-0 lg:pt-11">
      <h3 className="text-[13px] font-semibold">{missing.length ? "Still to post" : "Everyone has posted"}</h3>
      {total > 1 && <p className="text-xs text-ink-3">{total - missing.length} of {total} posted</p>}
      {missing.length > 0 && (
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {missing.map((m) => (
            <li key={m.id} className="flex min-h-10 items-center gap-2 py-1 text-[13px]">
              <Avatar person={m} /><span className="min-w-0 flex-1 truncate">{m.name}{m.id === uid && " (you)"}</span>
              {m.id !== uid && <Nudge people={[m]} day={day} now={now} />}
            </li>
          ))}
        </ul>
      )}
      {askable.length > 1 && <div className="mt-2"><Nudge people={askable} day={day} now={now} all /></div>}
      {(reminder || isAdmin) && (
        <p className="mt-3 text-xs text-ink-3">
          {reminder ? `Automatic reminder: ${clockLabel(reminder.time)}, ${daysLabel(reminder.days)}. ` : "No automatic reminder. "}
          {isAdmin && <Link href={href("settings?tab=notifications")} className="font-medium text-ink-2 underline underline-offset-2">{reminder ? "Change" : "Set a time"}</Link>}
        </p>
      )}
    </aside>
  );
}
/** One reminder per person per day from this browser, so nobody is mailed twice by a double click. */
function Nudge({ people, day, now, all }: { people: Member[]; day: Day; now: Day; all?: boolean }) {
  const { wid, uid, person } = useWorkspace();
  const key = `gm-nudged/${wid}/${uid}/${day}`;
  const done = (useStored(key) ?? "").split(",");
  const left = people.filter((p) => !done.includes(p.id));
  const nudge = () => {
    writeStored(key, [...done.filter(Boolean), ...left.map((p) => p.id)].join(","));
    void notify(wid, {
      recipientIds: left.map((p) => p.id), kind: "mention", title: `${person(uid).name} asked for your update`,
      body: day === now ? "Share what you finished, what is next and anything in the way." : `Your update for ${longDay(day)} is missing.`,
      href: day === now ? "updates" : `updates?day=${day}`,
    });
    toast(left.length === 1 ? `${left[0].name} was asked for an update` : `${left.length} people were asked for an update`);
  };
  if (!left.length) return all ? null : <span className="inline-flex items-center gap-1 pr-1 text-xs text-ink-3"><CalendarCheck className="size-3.5" aria-hidden />Asked</span>;
  if (all && left.length < 2) return null;
  return <Button size="sm" variant={all ? "secondary" : "ghost"} icon={BellRing} aria-label={all ? undefined : `Nudge ${left[0].name}`} onClick={nudge}>{all ? `Nudge all ${left.length}` : "Nudge"}</Button>;
}
