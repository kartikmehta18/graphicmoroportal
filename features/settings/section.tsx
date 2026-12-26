"use client";
import type { ReactNode } from "react";
import { toast } from "@/components/ui/toast";

export function Section({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-line py-7 first:pt-0 last:border-0">
      <h2 className="font-display text-base font-semibold">{title}</h2>
      {intro && <p className="mt-0.5 max-w-prose text-[13px] text-ink-3">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
export function Setting({ title, note, control }: { title: string; note?: ReactNode; control: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="min-w-0"><p className="font-medium">{title}</p>{note && <p className="text-[13px] text-ink-3">{note}</p>}</div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}
export async function copyLink(link: string) {
  try {
    await navigator.clipboard.writeText(link);
    toast("Link copied. It only works for the address you invited.");
  } catch {
    toast(`Copy this link: ${link}`);
  }
}
