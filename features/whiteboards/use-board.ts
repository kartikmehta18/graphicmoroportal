"use client";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { attempt } from "@/components/ui/toast";
import { ref } from "@/lib/data/core";
import { itemsCol, saveItems, touchBoard, type ItemPatch, type ItemWrite } from "@/lib/data/whiteboards";
import { useLiveDoc, useLiveQuery } from "@/lib/live";
import type { BoardItem, Whiteboard } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { readItem } from "./geometry";

/** What happens to each item: some new values, a whole new item, or null to delete it. */
export type Changes = Record<string, ItemPatch | null>;
interface Step { before: Changes; after: Changes }
const NOTHING: Changes = {};
const HISTORY = 100;
const NUDGE_PAUSE = 400;

function layer(items: Map<string, BoardItem>, changes: Changes) {
  const entries = Object.entries(changes);
  if (!entries.length) return items;
  const out = new Map(items);
  for (const [id, change] of entries) {
    const old = out.get(id);
    if (!change) out.delete(id);
    else if (old) out.set(id, { ...old, ...change });
    else if (change.type) out.set(id, { ...(change as Omit<BoardItem, "id">), id });
  }
  return out;
}
const withoutId = (item: BoardItem): ItemPatch => { const copy: Partial<BoardItem> = { ...item }; delete copy.id; return copy; };

/**
 * A whiteboard in three layers: what Firestore has, my changes on their way there, and the drag or nudge in progress.
 * Only the last one changes while the pointer moves, so nothing is written until it is let go.
 */
export function useBoard(id: string) {
  const { wid, uid } = useWorkspace();
  const board = useLiveDoc<Whiteboard>(`board/${wid}/${id}`, () => ref(wid, "boards", id));
  const remote = useLiveQuery<BoardItem>(`board-items/${wid}/${id}`, () => itemsCol(wid, id));
  const [sent, setSent] = useState<Record<string, { change: ItemPatch | null; mark: number }>>({});
  const [moving, setMoving] = useState<Changes>(NOTHING);
  const [history, setHistory] = useState<{ undo: Step[]; redo: Step[] }>({ undo: [], redo: [] });
  const nextMark = useRef(1);
  const pending = useRef<Changes>(NOTHING);
  const [nudging, setNudging] = useState(false);
  const touched = useRef(0);

  const saved = useMemo(() => {
    const stored = new Map(remote.data.flatMap((r) => { const i = readItem(r); return i ? [[i.id, i] as const] : []; }));
    return layer(stored, Object.fromEntries(Object.entries(sent).map(([k, v]) => [k, v.change])));
  }, [remote.data, sent]);
  const byId = useMemo(() => layer(saved, moving), [saved, moving]);
  const items = useMemo(() => [...byId.values()].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1)), [byId]);

  /** Shows and saves changes. Returns what they replaced, or null when nothing was left to change. */
  const write = (changes: Changes): Step | null => {
    const writes: ItemWrite[] = [];
    const step: Step = { before: {}, after: {} };
    for (const [key, change] of Object.entries(changes)) {
      const old = saved.get(key);
      if (!change) {
        if (!old) continue;
        writes.push({ id: key, kind: "delete" });
        step.before[key] = withoutId(old);
        step.after[key] = null;
      } else if (old) {
        const fresh = Object.fromEntries(Object.entries(change).filter(([k, v]) => k !== "createdBy" && old[k as keyof BoardItem] !== v)) as ItemPatch;
        if (!Object.keys(fresh).length) continue;
        writes.push({ id: key, kind: "update", data: fresh });
        step.before[key] = Object.fromEntries(Object.keys(fresh).map((k) => [k, old[k as keyof BoardItem]])) as ItemPatch;
        step.after[key] = fresh;
      } else if (change.type) {
        // The rules only accept new items in your own name, also when you bring back someone else's.
        const data = { ...change, createdBy: uid };
        writes.push({ id: key, kind: "create", data });
        step.before[key] = null;
        step.after[key] = data;
      }
    }
    if (!writes.length) return null;
    const mark = nextMark.current++;
    setSent((s) => {
      const next = { ...s };
      for (const w of writes) next[w.id] = { mark, change: w.kind === "delete" ? null : { ...(w.kind === "update" ? s[w.id]?.change : null), ...w.data } };
      return next;
    });
    void attempt(saveItems(wid, id, writes), "That change did not save. Check your connection and try again.").then(() =>
      setSent((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v.mark !== mark))));
    if (Date.now() - touched.current > 60_000) {
      touched.current = Date.now();
      touchBoard(wid, id).catch(() => {});
    }
    return step;
  };
  /** Saves a change and makes it one undo step. `before` replaces what undo goes back to. */
  const commit = (changes: Changes, before?: Changes) => {
    const step = write(changes);
    if (step || before) setHistory((h) => ({ undo: [...h.undo.slice(1 - HISTORY), { before: before ?? step!.before, after: step?.after ?? changes }], redo: [] }));
  };
  const travel = (from: "undo" | "redo") => {
    settle();
    const step = history[from].at(-1);
    if (!step) return;
    write(from === "undo" ? step.before : step.after);
    setHistory((h) => (from === "undo" ? { undo: h.undo.slice(0, -1), redo: [...h.redo, step] } : { undo: [...h.undo, step], redo: h.redo.slice(0, -1) }));
  };

  /** Shows changes without saving them. */
  const preview = (changes: Changes) => { pending.current = changes; setMoving(changes); };
  /** Saves what is being previewed. */
  const settle = () => {
    setNudging(false);
    const changes = pending.current;
    if (changes === NOTHING) return;
    preview(NOTHING);
    commit(changes);
  };
  const cancel = () => { setNudging(false); preview(NOTHING); };
  /** For repeated key presses: saved together once they pause. */
  const previewThenSettle = (changes: Changes) => { preview(changes); setNudging(true); };
  const save = useEffectEvent(settle);
  useEffect(() => {
    if (!nudging) return;
    const t = setTimeout(() => save(), NUDGE_PAUSE);
    return () => clearTimeout(t);
  }, [nudging, moving]);
  // Leaving the page must not lose the last nudge.
  useEffect(() => () => save(), []);

  return {
    wid, id, board: board.data, loading: board.loading || remote.loading, error: board.error ?? remote.error,
    items, byId, saved, write, commit, preview, previewThenSettle, settle, cancel,
    undo: () => travel("undo"), redo: () => travel("redo"), canUndo: history.undo.length > 0, canRedo: history.redo.length > 0,
  };
}
export type Board = ReturnType<typeof useBoard>;
