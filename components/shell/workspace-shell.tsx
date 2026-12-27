"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { AuthFrame } from "@/components/shell/auth-frame";
import { Opening } from "./opening";
import { TaskPanel } from "@/features/tasks/task-panel";
import { cn } from "@/lib/cn";
import { rememberWorkspace } from "@/lib/data/workspaces";
import { WorkspaceProvider } from "@/lib/workspace-context";
import { DueWork } from "./due-work";
import { NewTaskDialog } from "./new-task-dialog";
import { NotificationPrompt } from "./notification-prompt";
import { SearchDialog } from "./search-dialog";
import { ShellContext, type NewTaskDefaults, type ShellActions } from "./shell-context";
import { Sidebar } from "./sidebar";

export function ShellSkeleton() {
  return (
    <div className="flex h-dvh bg-rail">
      <div className="hidden w-64 shrink-0 bg-rail lg:block" />
      <div className="flex-1"><Opening label="Opening workspace" /></div>
    </div>
  );
}
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { wid } = useParams<{ wid: string }>();
  return (
    <WorkspaceProvider key={wid} wid={wid} loading={<ShellSkeleton />} missing={
      <AuthFrame title="You can’t open this workspace" intro="It was deleted, or your account is not a member. Ask an admin for an invitation.">
        <Link href="/start?choose" className="inline-flex h-10 items-center rounded-lg bg-brand px-4 font-medium text-on-brand hover:bg-brand-hover">See your workspaces</Link>
      </AuthFrame>
    }>
      <Frame wid={wid}>{children}</Frame>
    </WorkspaceProvider>
  );
}

function Frame({ wid, children }: { wid: string; children: ReactNode }) {
  const path = usePathname();
  const taskId = useSearchParams().get("task");
  const [drawerFor, setDrawerFor] = useState<string | null>(null);
  const [search, setSearch] = useState(false);
  const [draft, setDraft] = useState<NewTaskDefaults | null>(null);
  const drawer = drawerFor === path; // navigating closes the mobile drawer

  useEffect(() => { rememberWorkspace(wid).catch(() => {}); }, [wid]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch((s) => !s); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const actions = useMemo<ShellActions>(() => ({
    openSidebar: () => setDrawerFor(path), openSearch: () => setSearch(true), newTask: (d) => setDraft(d ?? {}),
  }), [path]);

  return (
    <ShellContext value={actions}>
      <DueWork />
      <div className="flex h-dvh overflow-hidden bg-rail lg:py-2 lg:pr-2">
        {drawer && <button type="button" aria-label="Close navigation" className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setDrawerFor(null)} />}
        <div className={cn("fixed inset-y-0 left-0 z-50 w-64 shrink-0 transition-transform lg:visible lg:static lg:translate-x-0", drawer ? "translate-x-0" : "invisible -translate-x-full")}><Sidebar /></div>
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-canvas lg:rounded-2xl lg:shadow-card"><NotificationPrompt />{children}</main>
      </div>
      {taskId && <TaskPanel key={taskId} taskId={taskId} />}
      {search && <SearchDialog onClose={() => setSearch(false)} />}
      {draft && <NewTaskDialog defaults={draft} onClose={() => setDraft(null)} />}
    </ShellContext>
  );
}
