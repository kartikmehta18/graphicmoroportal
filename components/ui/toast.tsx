"use client";
import { useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

interface Toast { id: number; text: string; tone: "info" | "error"; action?: { label: string; run: () => void } }
let items: Toast[] = [];
let next = 1;
const listeners = new Set<() => void>();
const set = (t: Toast[]) => { items = t; listeners.forEach((l) => l()); };
const dismiss = (id: number) => set(items.filter((t) => t.id !== id));

export function toast(text: string, opts: { tone?: "info" | "error"; action?: Toast["action"] } = {}) {
  const id = next++;
  set([...items.slice(-3), { id, text, tone: opts.tone ?? "info", action: opts.action }]);
  setTimeout(() => dismiss(id), opts.tone === "error" ? 8000 : 5000);
}
/** Runs a write and reports failure to the person. Resolves to undefined on failure. */
export async function attempt<T>(work: Promise<T>, failure = "That did not save. Check your connection and try again."): Promise<T | undefined> {
  try { return await work; } catch (e) {
    console.error(e);
    toast((e as { code?: string })?.code === "permission-denied" ? "You don’t have permission to do that." : failure, { tone: "error" });
    return undefined;
  }
}
const EMPTY: Toast[] = [];
export function Toaster() {
  const list = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => items, () => EMPTY);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[90] flex flex-col items-center gap-2 px-4">
      {list.map((t) => (
        <div key={t.id} role={t.tone === "error" ? "alert" : undefined} className={cn("animate-pop pointer-events-auto flex max-w-md items-center gap-3 rounded-xl px-4 py-2.5 text-sm shadow-pop", t.tone === "error" ? "bg-danger text-white dark:text-[#2a0c08]" : "bg-toast text-white")}>
          <span>{t.text}</span>
          {t.action && <button type="button" className="font-semibold underline underline-offset-2" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)}><X className="size-4" aria-hidden /></button>
        </div>
      ))}
    </div>
  );
}
