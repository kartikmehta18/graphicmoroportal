import { deleteDoc, setDoc, updateDoc } from "firebase/firestore";
import { cleanInput, type FormInput } from "@/features/forms/model";
import { me, newRef, now, ref, shortId } from "./core";

/** Starts closed, with two questions, so nobody outside sees a half-made form. */
export async function createForm(wid: string, input: Pick<FormInput, "title" | "listId" | "spaceId">): Promise<string> {
  const r = newRef(wid, "forms");
  await setDoc(r, {
    ...input, title: input.title.trim(), description: "", thanks: "Thank you. We have your answers and will take it from here.", assigneeIds: [], open: false,
    questions: [
      { id: shortId(), label: "What do you need?", help: "", type: "short", required: true, options: [], mapTo: "title" },
      { id: shortId(), label: "Tell us more", help: "", type: "long", required: false, options: [], mapTo: "body" },
    ],
    createdBy: me().uid, createdAt: now(),
  });
  return r.id;
}
export const saveForm = (wid: string, id: string, input: FormInput) => updateDoc(ref(wid, "forms", id), { ...cleanInput(input) });
export const setFormOpen = (wid: string, id: string, open: boolean) => updateDoc(ref(wid, "forms", id), { open });
/** Tasks made from its answers stay. */
export const deleteForm = (wid: string, id: string) => deleteDoc(ref(wid, "forms", id));
