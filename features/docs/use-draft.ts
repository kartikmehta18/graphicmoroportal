"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { getDocFromServer } from "firebase/firestore";
import { toast } from "@/components/ui/toast";
import { ref } from "@/lib/data/core";
import { createDocument, updateDocument } from "@/lib/data/docs";
import type { Doc } from "@/lib/types";
import { titleOf } from "./model";

type Key = "title" | "content";
const KEYS: Key[] = ["title", "content"];
/** `base` is the saved text the edit started from. */
type Edits = Partial<Record<Key, { text: string; base: string }>>;
type Texts = Partial<Record<Key, string>>;

const MAX_BYTES = 900_000; // Firestore's limit is 1 MiB per document
/** Text that could not be saved when its page was closed. */
const parked = new Map<string, Edits>();
const deletedHere = new Set<string>();
/** Stops the "this page was deleted" warning for a page you delete yourself. */
export const markDeleted = (id: string) => deletedHere.add(id);

export type SaveState = "saved" | "saving" | "unsaved" | "failed" | "too-long" | "conflict";

/**
 * Autosave that never writes over someone else's text. A field counts as in conflict when its saved
 * value is neither what this edit started from nor something this browser wrote.
 */
export function useDraft(wid: string, doc: Doc, reopen: () => void) {
  const [edits, setEdits] = useState<Edits>(() => parked.get(doc.id) ?? {});
  const [inFlight, setInFlight] = useState<Texts | null>(null);
  const [attempts, setAttempts] = useState({ n: 0, failed: false });
  const queue = useRef<Promise<void>>(Promise.resolve());
  const sent = useRef<Texts>({});

  const title = edits.title?.text ?? doc.title;
  const content = edits.content?.text ?? doc.content;
  const dirty = KEYS.filter((k) => edits[k] && edits[k].text !== doc[k]);
  const conflict = dirty.some((k) => doc[k] !== edits[k]!.base && doc[k] !== inFlight?.[k]);
  const tooLong = dirty.includes("content") && content.length > MAX_BYTES / 4 && new TextEncoder().encode(content).length > MAX_BYTES;
  const state: SaveState = conflict ? "conflict" : tooLong ? "too-long" : inFlight ? "saving" : !dirty.length ? "saved" : attempts.failed ? "failed" : "unsaved";

  const set = (key: Key, text: string) => setEdits((e) => {
    const next = { ...e, [key]: { text, base: e[key]?.base ?? doc[key] } };
    if (text === doc[key] && !inFlight) delete next[key];
    return next;
  });

  const run = async (mine: Edits, leaving: boolean) => {
    const keep = (why: string) => {
      if (!leaving) return;
      parked.set(doc.id, mine);
      toast(`“${titleOf({ title })}” was not saved. ${why}`, { tone: "error", action: { label: "Open it", run: reopen } });
    };
    const keys = KEYS.filter((k) => mine[k]);
    try {
      const snap = await getDocFromServer(ref(wid, "docs", doc.id));
      if (!snap.exists()) {
        if (!deletedHere.has(doc.id)) {
          toast("Someone deleted this page while you were writing.", { tone: "error", action: { label: "Save my text as a new page", run: () => void createDocument(wid, { title, content, spaceId: doc.spaceId }) } });
        }
        return;
      }
      const server = snap.data();
      if (keys.some((k) => ![mine[k]!.base, mine[k]!.text, sent.current[k]].includes(server[k]))) {
        keep("A teammate changed it at the same time.");
        setAttempts((a) => ({ n: a.n + 1, failed: false }));
        return;
      }
      const patch: Texts = Object.fromEntries(keys.map((k) => [k, mine[k]!.text]));
      sent.current = { ...sent.current, ...patch };
      setInFlight(patch);
      await updateDocument(wid, doc.id, patch);
      parked.delete(doc.id);
      setEdits((e) => {
        const next = { ...e };
        for (const k of keys) {
          if (next[k]?.text === patch[k]) delete next[k];
          else if (next[k]) next[k] = { text: next[k].text, base: patch[k]! };
        }
        return next;
      });
      setAttempts({ n: 0, failed: false });
    } catch (e) {
      console.warn("Page not saved", e);
      keep("Check your connection.");
      setAttempts((a) => ({ n: a.n + 1, failed: true }));
    } finally {
      setInFlight(null);
    }
  };
  const save = (leaving = false) => {
    if (!dirty.length || tooLong) return;
    if (conflict) {
      if (leaving) { parked.set(doc.id, edits); toast(`Your changes to “${titleOf({ title })}” are not saved. A teammate changed it at the same time.`, { tone: "error", action: { label: "Open it", run: reopen } }); }
      return;
    }
    const mine: Edits = Object.fromEntries(dirty.map((k) => [k, edits[k]]));
    queue.current = queue.current.then(() => run(mine, leaving));
  };

  const autosave = useEffectEvent(() => save());
  const flush = useEffectEvent((leaving: boolean) => save(leaving));
  const pending = dirty.length > 0;
  useEffect(() => {
    if (!pending || conflict) return;
    const t = setTimeout(autosave, attempts.failed ? 5000 : attempts.n ? 1500 : 800);
    return () => clearTimeout(t);
  }, [edits, pending, conflict, attempts]);
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === "hidden") flush(false); };
    document.addEventListener("visibilitychange", hidden);
    return () => { document.removeEventListener("visibilitychange", hidden); flush(true); };
  }, []);
  const unsafe = pending || !!inFlight;
  useEffect(() => {
    if (!unsafe) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsafe]);

  return {
    title, content, state, save, set,
    takeTheirs: () => { parked.delete(doc.id); setEdits({}); },
    keepMine: () => setEdits((e) => Object.fromEntries(KEYS.flatMap((k) => (e[k] ? [[k, { text: e[k].text, base: doc[k] }]] : [])))),
  };
}
