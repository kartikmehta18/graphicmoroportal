"use client";
import { useState } from "react";
import { DatePicker } from "@/components/pickers";
import { Button, Field, Input } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { addTime, updateTime } from "@/lib/data/time";
import { minutesLabel, today } from "@/lib/dates";
import type { Day, TimeEntry } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { parseDuration } from "./duration";
import { TaskPicker } from "./task-picker";

/** Logs time by hand, or edits an entry when one is given. */
export function EntryDialog({ entry, day: startDay, taskId: startTask = null, onClose }: { entry?: TimeEntry; day?: Day; taskId?: string | null; onClose: () => void }) {
  const { wid } = useWorkspace();
  const [taskId, setTask] = useState(entry ? entry.taskId : startTask);
  const [note, setNote] = useState(entry?.note ?? "");
  const [day, setDay] = useState<Day>(entry?.day ?? startDay ?? today());
  const [time, setTime] = useState(entry ? minutesLabel(entry.minutes) : "");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const minutes = parseDuration(time);
  const save = async () => {
    setTried(true);
    if (!minutes) return;
    setBusy(true);
    const patch = { taskId, note: note.trim(), day, minutes };
    const ok = await attempt((entry ? updateTime(wid, entry.id, patch) : addTime(wid, patch)).then(() => true));
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog title={entry ? "Edit time" : "Log time"} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Time spent" error={tried && !minutes ? "Type a time up to 24 hours, such as 1h 30m, 90m or 1.5h." : null} hint={minutes ? `Counts as ${minutesLabel(minutes)}.` : "For example 1h 30m, 90m or 1.5h."}>
          {(p) => <Input {...p} data-autofocus value={time} onChange={(e) => setTime(e.target.value)} autoComplete="off" />}
        </Field>
        <div className="space-y-1.5"><span className="block text-[13px] font-medium text-ink-2">Task (optional)</span><TaskPicker value={taskId} onChange={setTask} className="flex w-full [&>button]:flex-1" /></div>
        <Field label="Note (optional)">{(p) => <Input {...p} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <div className="flex items-center gap-2 text-[13px] font-medium text-ink-2">Day<DatePicker label="Day" value={day} onChange={(d) => setDay(d ?? today())} /></div>
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>{entry ? "Save" : "Log time"}</Button></div>
      </form>
    </Dialog>
  );
}
