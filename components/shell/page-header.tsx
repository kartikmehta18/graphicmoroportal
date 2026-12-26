"use client";
import type { ReactNode } from "react";
import { Menu as MenuIcon } from "lucide-react";
import { IconButton } from "@/components/ui/controls";
import { useShell } from "./shell-context";

/** Title bar for every workspace page. `children` is an optional second row (filters, tabs). */
export function PageHeader({ title, eyebrow, actions, children }: { title: ReactNode; eyebrow?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  const { openSidebar } = useShell();
  return (
    <header className="shrink-0 border-b border-line bg-surface px-4 sm:px-6">
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-2 short:min-h-11 short:py-1">
        <IconButton icon={MenuIcon} label="Open navigation" className="-ml-2 lg:hidden" onClick={openSidebar} />
        <div className="min-w-0 flex-1">
          {eyebrow && <div className="truncate text-xs text-ink-3 pointer-coarse:[&_a]:inline-block pointer-coarse:[&_a]:py-1">{eyebrow}</div>}
          <h1 className="truncate font-display text-lg leading-tight font-semibold">{title}</h1>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 pb-2.5 short:pb-1.5">{children}</div>}
    </header>
  );
}
