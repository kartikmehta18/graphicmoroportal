"use client";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { limit, orderBy, query, where, type CollectionReference } from "firebase/firestore";
import { col } from "@/lib/data/core";
import { useLiveQuery } from "@/lib/live";
import type { Channel, Message } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

export function useMedia(media: string) {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(media); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia(media).matches, () => false);
}
export const useTabVisible = () => useSyncExternalStore(
  (cb) => { document.addEventListener("visibilitychange", cb); return () => document.removeEventListener("visibilitychange", cb); },
  () => document.visibilityState === "visible", () => false);

/** False until both channel queries of the workspace have answered. They are the same queries, so Firestore shares the listener. */
export function useChannelsReady() {
  const { wid, uid, members } = useWorkspace();
  const open = useLiveQuery<Channel>(`chat-open/${wid}`, () => query(col(wid, "channels"), where("private", "==", false)));
  const mine = useLiveQuery<Channel>(`chat-mine/${wid}/${uid}`, () => query(col(wid, "channels"), where("memberIds", "array-contains", uid)));
  return !open.loading && !mine.loading && members.length > 0;
}
export function useChannelLabel() {
  const { uid, person } = useWorkspace();
  const other = (c: Channel) => (c.type === "dm" ? person(c.memberIds.find((id) => id !== uid) ?? uid) : null);
  return { other, label: (c: Channel) => other(c)?.name ?? c.name, hashed: (c: Channel) => other(c)?.name ?? `#${c.name}` };
}

const PAGE = 100;
/** Newest messages, oldest first. The old ones stay on screen while a bigger page or a new visit loads. */
export function useMessages(key: string, collection: () => CollectionReference) {
  const [size, setSize] = useState(PAGE);
  const live = useLiveQuery<Message>(`${key}/${size}`, () => query(collection(), orderBy("createdAt", "desc"), limit(size)));
  const [kept, setKept] = useState<Message[] | null>(null);
  if (!live.loading && live.data !== kept) setKept(live.data);
  const items = useMemo(() => [...(kept ?? [])].reverse(), [kept]);
  return { items, ready: kept !== null, loading: live.loading || live.data !== kept, error: live.error, hasMore: (kept?.length ?? 0) >= size, loadMore: () => setSize(size + PAGE) };
}

interface Position { started: boolean; stuck: boolean; id: string | null; top: number }
const rowsOf = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>("[data-mid]")];
function measure(box: HTMLElement, pos: Position) {
  const edge = box.getBoundingClientRect().top;
  const row = rowsOf(box).find((r) => r.getBoundingClientRect().bottom > edge);
  pos.stuck = box.scrollHeight - box.scrollTop - box.clientHeight < 48;
  pos.id = row?.dataset.mid ?? null;
  pos.top = row ? row.getBoundingClientRect().top - edge : 0;
}
/**
 * Follows the newest message only while the reader is at the bottom. Otherwise the message at the top edge stays put,
 * whether older ones load above it or the window changes size. `start` is a selector for where to open.
 */
export function useStickyScroll(items: Message[], ready: boolean, start: string) {
  const boxRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const pos = useRef<Position>({ started: false, stuck: true, id: null, top: 0 });
  const newest = items.at(-1)?.createdAt ?? 0;
  const [leftAt, setLeftAt] = useState<number | null>(null);

  const settle = useEffectEvent(() => {
    const box = boxRef.current;
    const p = pos.current;
    if (!box?.clientHeight || !ready) return;
    const edge = box.getBoundingClientRect().top;
    if (!p.started) {
      const target = box.querySelector(start);
      box.scrollTop = target ? box.scrollTop + target.getBoundingClientRect().top - edge - 72 : box.scrollHeight;
      p.started = true;
      measure(box, p);
    } else if (p.stuck) box.scrollTop = box.scrollHeight;
    else {
      const row = rowsOf(box).find((r) => r.dataset.mid === p.id);
      if (row) box.scrollTop += row.getBoundingClientRect().top - edge - p.top;
    }
  });
  useLayoutEffect(() => settle(), [items, ready]);
  useEffect(() => {
    const ro = new ResizeObserver(() => settle());
    if (boxRef.current) ro.observe(boxRef.current);
    if (innerRef.current) ro.observe(innerRef.current);
    return () => ro.disconnect();
  }, []);

  const onScroll = () => {
    const box = boxRef.current;
    if (!box?.clientHeight || !pos.current.started) return;
    measure(box, pos.current);
    const { stuck } = pos.current;
    setLeftAt((v) => (stuck ? null : v ?? newest));
  };
  const toBottom = () => {
    pos.current.stuck = true;
    if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
    setLeftAt(null);
  };
  return { boxRef, innerRef, onScroll, toBottom, away: leftAt !== null, hasNew: leftAt !== null && newest > leftAt };
}
