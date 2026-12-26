"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";

type Commit = (next: string) => Promise<unknown> | false | void;
interface Draft { text: string; /** What was saved when typing began. */ base: string; saving: boolean }

/**
 * State for a text field that saves on blur. Until someone types, it follows the live value.
 * If a teammate saves the same field meanwhile, nothing is written until the person picks a version.
 * `commit` returns false to refuse the text and keep it in the field.
 */
export function useDraft(saved: string, commit: Commit, what: string) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const live = useRef<Draft | null>(null);
  const put = (d: Draft | null) => { live.current = d; setDraft(d); };
  const clashes = (d: Draft | null) => !!d && !d.saving && saved !== d.base && saved !== d.text;

  const send = (d: Draft) => {
    if (d.text === saved) return put(null);
    const work = commit(d.text);
    if (work === false) return;
    const sent = { ...d, saving: true };
    put(sent);
    void Promise.resolve(work).finally(() => { if (live.current === sent) put(null); });
  };
  const flush = () => { const d = live.current; if (d && !d.saving && !clashes(d)) send(d); };

  const leave = useEffectEvent(() => {
    const d = live.current;
    if (!d || d.saving) return;
    live.current = null;
    if (clashes(d)) toast(`Your change to ${what} was not saved, because someone else changed it first.`, { tone: "error", action: { label: "Save mine", run: () => { commit(d.text); } } });
    else if (d.text !== saved) commit(d.text);
  });
  useEffect(() => () => leave(), []);

  return {
    text: draft?.text ?? saved,
    conflict: clashes(draft),
    change: (text: string) => put({ text, base: draft ? (draft.saving ? draft.text : draft.base) : saved, saving: false }),
    flush,
    reset: () => put(null),
    keepMine: () => { if (live.current) send(live.current); },
  };
}

export function ConflictNote({ draft, what }: { draft: ReturnType<typeof useDraft>; what: string }) {
  if (!draft.conflict) return null;
  return (
    <p role="alert" className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-sun-soft px-3 py-2 text-[13px] text-sun-ink">
      <span className="min-w-0 flex-1">Someone else changed {what} while you were typing.</span>
      <button type="button" className="font-semibold underline underline-offset-2" onClick={draft.keepMine}>Keep mine</button>
      <button type="button" className="font-semibold underline underline-offset-2" onClick={draft.reset}>Use theirs</button>
    </p>
  );
}
