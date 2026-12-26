"use client";
import { useEffect, useEffectEvent, useState } from "react";
import { onSnapshot, Timestamp, type DocumentData, type DocumentReference, type DocumentSnapshot, type Query } from "firebase/firestore";

/** Firestore document -> plain object with `id`, timestamps as epoch ms. */
export function fromSnap<T>(snap: DocumentSnapshot<DocumentData>): T {
  const raw = snap.data({ serverTimestamps: "estimate" }) ?? {};
  const out: Record<string, unknown> = { id: snap.id };
  for (const [k, v] of Object.entries(raw)) out[k] = v instanceof Timestamp ? v.toMillis() : v;
  return out as T;
}

interface Live<D> {
  data: D;
  loading: boolean;
  error: Error | null;
}

const EMPTY: never[] = [];

/** Realtime query. Pass a key that identifies the query, or null to stay idle. */
export function useLiveQuery<T>(key: string | null, build: () => Query): Live<T[]> {
  const [state, setState] = useState<{ key: string | null; data: T[]; error: Error | null }>({ key: null, data: EMPTY, error: null });
  const start = useEffectEvent(build);
  useEffect(() => {
    if (!key) return;
    return onSnapshot(
      start(),
      (s) => setState({ key, data: s.docs.map((d) => fromSnap<T>(d)), error: null }),
      (error) => {
        console.error(`Live query "${key}" failed`, error);
        setState({ key, data: EMPTY, error });
      },
    );
  }, [key]);
  const current = state.key === key;
  return { data: current ? state.data : EMPTY, loading: !!key && !current, error: current ? state.error : null };
}

/** Realtime document. `data` is null when it does not exist. */
export function useLiveDoc<T>(key: string | null, build: () => DocumentReference): Live<T | null> {
  const [state, setState] = useState<{ key: string | null; data: T | null; error: Error | null }>({ key: null, data: null, error: null });
  const start = useEffectEvent(build);
  useEffect(() => {
    if (!key) return;
    return onSnapshot(
      start(),
      (s) => setState({ key, data: s.exists() ? fromSnap<T>(s) : null, error: null }),
      (error) => {
        console.error(`Live document "${key}" failed`, error);
        setState({ key, data: null, error });
      },
    );
  }, [key]);
  const current = state.key === key;
  return { data: current ? state.data : null, loading: !!key && !current, error: current ? state.error : null };
}
