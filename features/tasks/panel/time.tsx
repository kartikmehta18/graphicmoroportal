"use client";
import { useEffect, useState } from "react";
import { query, where } from "firebase/firestore";
import { Play, Square, Trash2 } from "lucide-react";
import { DatePicker } from "@/components/pickers";
import { Avatar } from "@/components/ui/avatar";
import { Button, ErrorNote, Field, IconButton, Input } from "@/components/ui/controls";
import { Popover, useClosePopover } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { col } from "@/lib/data/core";
import { addTime, deleteTime, startTimer, stopTimer } from "@/lib/data/time";
import { dayLabel, minutesLabel, today } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import type { Task, TimeEntry } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { parseDuration } from "@/features/time/duration";
import { quote } from "./helpers";
import { Section } from "./parts";

export function TimeTracked({ task }: { task: Task }) {
  const { wid, uid, person, tasks, runningTimer } = useWorkspace();
  const entries = useLiveQuery<TimeEntry>(`task-time/${wid}/${task.id}`, () => query(col(wid, "timeEntries"), where("taskId", "==", task.id)));
  const [all, setAll] = useState(false);
  const mine = runningTimer?.taskId === task.id ? runningTimer : null;
  const ended = entries.data.filter((e) => e.endedAt !== null).sort((a, b) => b.startedAt - a.startedAt);
  const others = entries.data.filter((e) => e.endedAt === null && e.userId !== uid);
  const total = ended.reduce((n, e) => n + e.minutes, 0);
  const start = async () => {
    const before = runningTimer;
    if (!(await attempt(startTimer(wid, { taskId: task.id }, before).then(() => true))) || !before) return;
    const other = tasks.find((t) => t.id === before.taskId);
    toast(`Timer started. The one ${other ? `on ${quote(other.title)}` : "you had running"} was stopped.`);
  };
  const shown = all ? ended : ended.slice(0, 3);
  const note = [total ? minutesLabel(total) : "", task.estimateMinutes ? `${total ? "of" : "Estimated"} ${minutesLabel(task.estimateMinutes)}${total ? " estimated" : ""}` : ""].filter(Boolean).join(" ");
  return (
    <Section title="Time tracked" note={note || undefined} action={<>
      <Popover label="Log time" align="end" className="w-72 p-3" trigger={(p) => <Button size="sm" variant="ghost" {...p}>Log time</Button>}><LogForm taskId={task.id} /></Popover>
      {mine
        ? <Button size="sm" icon={Square} onClick={() => void attempt(stopTimer(wid, mine))}>Stop <Clock from={mine.startedAt} /></Button>
        : <Button size="sm" icon={Play} onClick={() => void start()}>Start timer</Button>}
    </>}>
      {entries.error && <ErrorNote>Tracked time did not load. Close this task and open it again.</ErrorNote>}
      {task.estimateMinutes !== null && total > task.estimateMinutes && <p className="text-[13px] text-sun-ink">{minutesLabel(total - task.estimateMinutes)} over the estimate</p>}
      {others.map((e) => <p key={e.id} className="text-[13px] text-ink-3">{person(e.userId).name} is timing this now.</p>)}
      <ul>
        {shown.map((e) => (
          <li key={e.id} className="flex min-h-8 items-center gap-2 text-[13px]">
            <Avatar person={person(e.userId)} size="xs" />
            <span className="shrink-0 font-medium tabular-nums">{minutesLabel(e.minutes)}</span>
            <span className="shrink-0 text-ink-3">{dayLabel(e.day)}</span>
            <span className="min-w-0 flex-1 truncate text-ink-2">{e.note}</span>
            {e.userId === uid && <IconButton icon={Trash2} label={`Delete ${minutesLabel(e.minutes)} logged ${dayLabel(e.day)}`} className="size-7" onClick={() => void attempt(deleteTime(wid, e.id))} />}
          </li>
        ))}
      </ul>
      {ended.length > 3 && <button type="button" className="py-1 text-[13px] font-medium text-brand-ink hover:underline" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${ended.length} entries`}</button>}
    </Section>
  );
}
function Clock({ from }: { from: number }) {
  const [now, setNow] = useState(from);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);
  const s = Math.max(0, Math.floor((now - from) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return <span role="timer" className="tabular-nums">{Math.floor(s / 3600)}:{two(Math.floor(s / 60) % 60)}:{two(s % 60)}</span>;
}
function LogForm({ taskId }: { taskId: string }) {
  const { wid } = useWorkspace();
  const close = useClosePopover();
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [day, setDay] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    const minutes = parseDuration(text);
    if (!minutes) return setError("Write a time up to 24 hours, such as 45m or 1h 30m.");
    if (await attempt(addTime(wid, { taskId, note: note.trim(), day, minutes }).then(() => true))) close();
  };
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Field label="Time spent" error={error}>{(p) => <Input {...p} data-autofocus placeholder="1h 30m" value={text} onChange={(e) => { setText(e.target.value); setError(null); }} />}</Field>
      <Field label="Note (optional)">{(p) => <Input {...p} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <div className="flex items-center justify-between text-[13px] text-ink-2">Day<DatePicker label="Day" value={day} onChange={(d) => setDay(d ?? today())} /></div>
      <Button type="submit" size="sm" variant="primary" className="w-full" disabled={!text.trim()}>Log time</Button>
    </form>
  );
}
