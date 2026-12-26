import type { ReactNode } from "react";
import { LogoMark } from "@/components/ui/logo";
import { APP_NAME } from "@/lib/constants";

export function AuthFrame({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  return (
    <main className="paper flex min-h-full items-center justify-center p-5">
      <div className="w-full max-w-md min-w-0 wrap-anywhere">
        <p className="mb-8 flex items-center gap-2 font-display text-lg font-semibold"><LogoMark />{APP_NAME}</p>
        <h1 className="font-display text-3xl leading-tight font-semibold">{title}</h1>
        {intro && <p className="mt-2 text-ink-2">{intro}</p>}
        <div className="mt-7 space-y-4">{children}</div>
      </div>
    </main>
  );
}
