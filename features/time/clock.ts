import { useSyncExternalStore } from "react";

/** One shared clock, so components never read the time while rendering. 0 until the first tick. */
let now = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();
const tick = () => { now = Date.now(); listeners.forEach((l) => l()); };
function subscribe(l: () => void) {
  listeners.add(l);
  now = Date.now();
  timer ??= setInterval(tick, 1000);
  return () => {
    listeners.delete(l);
    if (!listeners.size && timer) { clearInterval(timer); timer = null; }
  };
}
export const useNow = () => useSyncExternalStore(subscribe, () => now, () => 0);
/** Re-renders once a minute. */
export const useMinute = () => useSyncExternalStore(subscribe, () => Math.floor(now / 60_000) * 60_000, () => 0);
