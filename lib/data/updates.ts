import { arrayRemove, arrayUnion, deleteDoc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { today } from "../dates";
import type { DailyUpdate, Day } from "../types";
import { me, now, ref } from "./core";
import { notifyTeam } from "./notifications";

export const updateId = (day: Day, uid: string) => `${day}_${uid}`;
export type UpdateInput = Pick<DailyUpdate, "done" | "today" | "blockers" | "mood" | "taskIds">;

export async function saveDailyUpdate(wid: string, day: Day, input: UpdateInput) {
  const uid = me().uid;
  const r = ref(wid, "updates", updateId(day, uid));
  if ((await getDoc(r)).exists()) await updateDoc(r, { ...input, updatedAt: now() });
  else {
    await setDoc(r, { ...input, day, authorId: uid, reactions: {}, createdAt: now(), updatedAt: now() });
    // Only today's first post is news. Edits and past days stay quiet.
    if (day === today()) void notifyTeam(wid, { kind: "update", title: `${me().displayName ?? "A teammate"} shared today’s update`, body: input.today || input.done || input.blockers, href: `updates?day=${day}`, key: `update_${day}_${uid}` });
  }
}
export const deleteDailyUpdate = (wid: string, id: string) => deleteDoc(ref(wid, "updates", id));
export const reactToUpdate = (wid: string, u: DailyUpdate, emoji: string) => {
  const uid = me().uid;
  const on = !(u.reactions[emoji] ?? []).includes(uid);
  return updateDoc(ref(wid, "updates", u.id), { [`reactions.${emoji}`]: on ? arrayUnion(uid) : arrayRemove(uid) });
};
