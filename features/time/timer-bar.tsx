"use client";
import { useState } from "react";
import { Play, Square } from "lucide-react";
import { Button, Input } from "@/components/ui/controls";
import { attempt } from "@/components/ui/toast";
import { startTimer, stopTimer, updateTime } from "@/lib/data/time";
import { dateTimeLabel, timeLabel, today } from "@/lib/dates";
import type { TimeEntry } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { useNow } from "./clock";
import { clockLabel } from "./duration";
import { TaskPicker } from "./task-picker";

const ROW = "flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-3";

export function TimerBar() {
  const { runningTimer } = useWorkspace();
  return runningTimer ? <Running key={runningTimer.id} timer={runningTimer} /> : <Idle />;
}
function Idle() {
  const { wid } = useWorkspace();
  const [note, setNote] = useState("");
  const [taskId, setTask] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const start = async () => { setBusy(true); await attempt(startTimer(wid, { taskId, note: note.trim() }, null), "The timer did not start. Check your connection and try again."); setBusy(false); };
  return (
    <form aria-label="Timer" className={ROW} onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <Input aria-label="What are you working on?" placeholder="What are you working on?" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="min-w-48 flex-[2]" />
      <TaskPicker value={taskId} onChange={setTask} className="min-w-40 flex-1" />
      <Button type="submit" variant="primary" icon={Play} busy={busy}>Start timer</Button>
    </form>
  );
}
function Running({ timer }: { timer: TimeEntry }) {
  const { wid } = useWorkspace();
  const now = useNow();
  const [note, setNote] = useState(timer.note);
  const [busy, setBusy] = useState(false);
  const saveNote = () => (note.trim() === timer.note ? Promise.resolve() : updateTime(wid, timer.id, { note: note.trim() }));
  const stop = async () => { setBusy(true); await attempt(saveNote().then(() => stopTimer(wid, timer)), "The timer is still running. Check your connection and try again."); setBusy(false); };
  const old = timer.day !== today();
  return (
    <form aria-label="Timer" className={`${ROW} border-brand bg-brand-soft`} onSubmit={(e) => { e.preventDefault(); void attempt(saveNote()); }}>
      <Input aria-label="What are you working on?" placeholder="Add a note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => void attempt(saveNote())} className="min-w-48 flex-[2]" />
      <TaskPicker value={timer.taskId} onChange={(taskId) => void attempt(updateTime(wid, timer.id, { taskId }))} className="min-w-40 flex-1" />
      <span role="timer" aria-label="Time on this timer" className="min-w-20 text-right font-display text-xl font-semibold tabular-nums text-brand-ink">{clockLabel(now ? now - timer.startedAt : 0)}</span>
      <Button variant="primary" icon={Square} busy={busy} onClick={() => void stop()}>Stop</Button>
      <p className="w-full text-xs text-ink-2">{old ? `Running since ${dateTimeLabel(timer.startedAt)}. If you forgot to stop it, stop it now and correct the time below.` : `Started at ${timeLabel(timer.startedAt)}.`}</p>
    </form>
  );
}
