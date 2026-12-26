"use client";
import { useEffect, useEffectEvent, useRef, type KeyboardEvent } from "react";
import Link from "next/link";
import { Check, RotateCcw, SearchX, X } from "lucide-react";
import { Button, EmptyState, IconButton, Spinner } from "@/components/ui/controls";
import { closeTask, openTask, useHref } from "@/lib/nav";
import type { Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { CustomFields } from "@/features/fields/panel-section";
import { Checklist } from "./panel/checklist";
import { Description } from "./panel/description";
import { Composer, Feed } from "./panel/feed";
import { Fields, TitleField } from "./panel/fields";
import { useStatusChange } from "./panel/parts";
import { Dependencies, Links } from "./panel/relations";
import { Subtasks } from "./panel/subtasks";
import { TaskMenu } from "./panel/task-menu";
import { TimeTracked } from "./panel/time";

/** Blur first, so a field that saves on blur is written before the panel goes. */
const leave = () => { (document.activeElement as HTMLElement | null)?.blur(); closeTask(); };
const LAYERS = '[data-floating],[aria-modal="true"],[aria-live]';

export function TaskPanel({ taskId }: { taskId: string }) {
  const { tasks, tasksLoading } = useWorkspace();
  const task = tasks.find((t) => t.id === taskId);
  const panel = useRef<HTMLDivElement>(null);

  const onEscape = useEffectEvent((e: globalThis.KeyboardEvent) => {
    // Menus and dialogs stop Escape themselves; a second modal means this panel is not on top.
    if (e.key !== "Escape" || e.defaultPrevented || document.querySelectorAll('[aria-modal="true"]').length > 1) return;
    leave();
  });
  useEffect(() => {
    const el = panel.current;
    const before = document.activeElement as HTMLElement | null;
    el?.focus({ preventScroll: true });
    const keepInside = (e: FocusEvent) => { const t = e.target as Element; if (!el?.contains(t) && !t.closest(LAYERS)) el?.focus({ preventScroll: true }); };
    window.addEventListener("keydown", onEscape);
    document.addEventListener("focusin", keepInside);
    return () => {
      window.removeEventListener("keydown", onEscape);
      document.removeEventListener("focusin", keepInside);
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Tab" || !panel.current?.contains(e.target as Node)) return;
    const f = [...panel.current.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea,select,[tabindex="0"]')];
    const [first, last] = [f[0], f[f.length - 1]];
    const at = document.activeElement;
    if (e.shiftKey ? at === first || at === panel.current : at === last) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
  };
  return (
    <div className="fixed inset-0 z-[55] flex justify-end bg-black/40" onClick={(e) => { if (e.target === e.currentTarget) leave(); }} onKeyDown={onKeyDown}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={task ? `Task: ${task.title}` : "Task"} tabIndex={-1} className="animate-slide flex h-dvh w-full max-w-2xl flex-col bg-canvas shadow-pop outline-none sm:border-l sm:border-line">
        {task ? <Open task={task} panel={panel} /> : (
          <>
            <div className="flex h-14 shrink-0 items-center justify-end border-b border-line bg-surface px-4"><IconButton icon={X} label="Close task" onClick={leave} /></div>
            {tasksLoading ? <Spinner label="Opening task" /> : <EmptyState icon={SearchX} title="This task is gone" action={<Button onClick={leave}>Close</Button>}>It was deleted, or the link points to a task that is not in this workspace.</EmptyState>}
          </>
        )}
      </div>
    </div>
  );
}

function Open({ task, panel }: { task: Task; panel: React.RefObject<HTMLDivElement | null> }) {
  const { isDone, statusesOf } = useWorkspace();
  const { change, dialog } = useStatusChange();
  const body = useRef<HTMLDivElement>(null);
  const done = isDone(task);
  const target = statusesOf(task.spaceId).find((s) => (s.kind === "done") !== done);
  const toEnd = () => setTimeout(() => body.current?.scrollTo({ top: body.current.scrollHeight, behavior: "smooth" }), 80);
  return (
    <>
      <header className="flex min-h-14 shrink-0 items-center gap-1 border-b border-line bg-surface pr-3 pl-4 sm:pl-6">
        <Breadcrumb task={task} />
        {target && <Button size="sm" variant={done ? "ghost" : "secondary"} icon={done ? RotateCcw : Check} onClick={() => change(task, target)}>{done ? "Reopen" : "Mark done"}</Button>}
        <TaskMenu task={task} />
        <IconButton icon={X} label="Close task" onClick={leave} />
      </header>
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 sm:px-6">
        <TitleField task={task} />
        <Fields task={task} onStatus={change} />
        <CustomFields task={task} />
        <Description task={task} />
        {!task.parentId && <Subtasks task={task} onStatus={change} />}
        <Checklist task={task} />
        <Dependencies task={task} />
        <Links task={task} />
        <TimeTracked task={task} />
        <Feed task={task} />
      </div>
      <Composer task={task} onLeave={() => panel.current?.focus()} onSent={toEnd} />
      {dialog}
    </>
  );
}

function Breadcrumb({ task }: { task: Task }) {
  const { spaces, folders, lists, tasks } = useWorkspace();
  const href = useHref();
  const list = lists.find((l) => l.id === task.listId);
  const space = spaces.find((s) => s.id === task.spaceId);
  const folder = folders.find((f) => f.id === list?.folderId);
  const parent = tasks.find((t) => t.id === task.parentId);
  const step = "min-w-0 truncate rounded hover:text-ink hover:underline";
  const crumbs = [
    space && <Link href={href(`s/${space.id}`)} className={step}>{space.name}</Link>,
    folder && <span className="min-w-0 truncate">{folder.name}</span>,
    list && <Link href={href(`l/${list.id}`)} className={step}>{list.name}</Link>,
    parent && <button type="button" aria-label={`Parent task: ${parent.title}`} className={`${step} font-medium text-ink-2`} onClick={() => openTask(parent.id)}>{parent.title}</button>,
  ].filter(Boolean);
  return (
    <nav aria-label="Where this task lives" className="min-w-0 flex-1">
      <ol className="flex min-w-0 items-center gap-1.5 text-[13px] text-ink-3">
        {crumbs.map((c, i) => <li key={i} className="flex min-w-0 items-center gap-1.5">{i > 0 && <span aria-hidden>/</span>}{c}</li>)}
      </ol>
    </nav>
  );
}
