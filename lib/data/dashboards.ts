import { deleteDoc, runTransaction, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import type { Dashboard, Widget } from "../types";
import { me, newRef, now, ref } from "./core";

export const MAX_WIDGETS = 40;

export async function createDashboard(wid: string, name: string, widgets: Widget[] = []) {
  const r = newRef(wid, "dashboards");
  await setDoc(r, { name: name.trim().slice(0, 120), widgets, createdBy: me().uid, createdAt: now() });
  return r.id;
}
export const renameDashboard = (wid: string, id: string, name: string) => updateDoc(ref(wid, "dashboards", id), { name: name.trim() });
export const deleteDashboard = (wid: string, id: string) => deleteDoc(ref(wid, "dashboards", id));

/** Reads the newest widgets first, so a change to one widget never undoes a teammate's change to another. */
export const changeWidgets = (wid: string, id: string, change: (widgets: Widget[]) => Widget[]) =>
  runTransaction(db, async (tx) => {
    const r = ref(wid, "dashboards", id);
    const snap = await tx.get(r);
    if (!snap.exists()) throw new Error("This dashboard was deleted.");
    tx.update(r, { widgets: change(((snap.data() as Dashboard).widgets ?? []).filter(Boolean)) });
  });
