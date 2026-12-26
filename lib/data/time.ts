import { deleteDoc, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../firebase";
import { fromDay, toDay } from "../dates";
import type { Day, TimeEntry } from "../types";
import { me, newRef, ref } from "./core";

const elapsed = (e: TimeEntry, end: number) => Math.max(1, Math.round((end - e.startedAt) / 60_000));

/** Starts a timer; a running one is stopped first. */
export async function startTimer(wid: string, input: { taskId: string | null; note?: string }, running: TimeEntry | null) {
  const t = Date.now();
  const b = writeBatch(db);
  if (running) b.update(ref(wid, "timeEntries", running.id), { endedAt: t, minutes: elapsed(running, t) });
  b.set(newRef(wid, "timeEntries"), { userId: me().uid, taskId: input.taskId, note: input.note ?? "", day: toDay(t), startedAt: t, endedAt: null, minutes: 0 });
  await b.commit();
}
export const stopTimer = (wid: string, running: TimeEntry) => {
  const t = Date.now();
  return updateDoc(ref(wid, "timeEntries", running.id), { endedAt: t, minutes: elapsed(running, t) });
};
export async function addTime(wid: string, input: { taskId: string | null; note: string; day: Day; minutes: number }) {
  const startedAt = fromDay(input.day).getTime() + 9 * 3_600_000;
  await setDoc(newRef(wid, "timeEntries"), { ...input, userId: me().uid, startedAt, endedAt: startedAt + input.minutes * 60_000 });
}
export const updateTime = (wid: string, id: string, patch: Partial<Pick<TimeEntry, "note" | "minutes" | "day" | "taskId">>) => updateDoc(ref(wid, "timeEntries", id), patch);
export const deleteTime = (wid: string, id: string) => deleteDoc(ref(wid, "timeEntries", id));
