"use client";
import { createContext, use } from "react";
import type { Day } from "@/lib/types";

export interface NewTaskDefaults { listId?: string; statusId?: string; dueDate?: Day; assigneeIds?: string[]; title?: string; description?: string }
export interface ShellActions {
  openSidebar: () => void;
  openSearch: () => void;
  /** Opens the create-task dialog, optionally prefilled. */
  newTask: (defaults?: NewTaskDefaults) => void;
}
export const ShellContext = createContext<ShellActions | null>(null);
export function useShell() {
  const v = use(ShellContext);
  if (!v) throw new Error("useShell must be used inside a workspace page.");
  return v;
}
