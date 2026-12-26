"use client";
import { useLayoutEffect, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from "react";
import { Plus } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { Button } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { setStatus } from "@/lib/data/tasks";
import type { Status, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

export function Section({ title, note, action, children }: { title: string; note?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <section aria-label={title} className="border-t border-line py-3">
      <div className="flex min-h-8 items-center gap-2">
        <h3 className="font-display text-[15px] font-semibold">{title}</h3>
        {note && <span className="min-w-0 truncate text-[13px] text-ink-3">{note}</span>}
        {action && <div className="ml-auto flex shrink-0 items-center gap-1">{action}</div>}
      </div>
      {children}
    </section>
  );
}
export const AddButton = ({ label, onClick, open }: { label: string; onClick: () => void; open?: boolean }) =>
  <Button size="sm" variant="ghost" icon={Plus} aria-expanded={open} onClick={onClick}>{label}</Button>;

/** One-line box for adding several things in a row: Enter adds and keeps the box, Escape closes it. */
export function AddRow({ label, placeholder, maxLength = 300, onAdd, onClose }: { label: string; placeholder: string; maxLength?: number; onAdd: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const add = () => { if (text.trim()) { onAdd(text.trim()); setText(""); } };
  return (
    <input autoFocus value={text} maxLength={maxLength} aria-label={label} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={add}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") { e.preventDefault(); add(); }
        if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      }}
      className="mt-1 h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25" />
  );
}

/** Textarea as tall as its text. */
export function GrowingText({ className, value, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => { el.style.height = "0"; el.style.height = `${el.scrollHeight}px`; };
    fit();
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; fit(); } });
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);
  return <textarea ref={box} rows={1} value={value} className={cn("block w-full resize-none overflow-hidden", className)} {...rest} />;
}

/** Changes status, but asks first when a task is finished before the ones it waits for. */
export function useStatusChange() {
  const { wid, tasks, isDone } = useWorkspace();
  const [ask, setAsk] = useState<{ task: Task; status: Status; open: Task[] } | null>(null);
  const change = (task: Task, status: Status) => {
    if (status.id === task.statusId) return;
    const open = status.kind === "done" && !isDone(task) ? tasks.filter((t) => task.blockedBy.includes(t.id) && !isDone(t)) : [];
    if (open.length) setAsk({ task, status, open });
    else void attempt(setStatus(wid, task, status));
  };
  const dialog = ask && (
    <Dialog title="Finish this before its blockers?" onClose={() => setAsk(null)} footer={<>
      <Button data-autofocus onClick={() => setAsk(null)}>Keep it open</Button>
      <Button variant="primary" onClick={() => { setAsk(null); void attempt(setStatus(wid, ask.task, ask.status)); }}>Finish anyway</Button>
    </>}>
      <p className="text-sm text-ink-2">{quoteTitle(ask.task)} is waiting for {ask.open.length === 1 ? "a task that is" : `${ask.open.length} tasks that are`} still open:</p>
      <ul className="mt-2 space-y-1">{ask.open.map((t) => <TaskLine key={t.id} task={t} />)}</ul>
    </Dialog>
  );
  return { change, dialog };
}
const quoteTitle = (t: Task) => `“${t.title}”`;
function TaskLine({ task }: { task: Task }) {
  const { statusOf } = useWorkspace();
  const s = statusOf(task);
  return <li className="flex items-center gap-2 text-sm"><StatusDot status={s} /><span className="min-w-0 flex-1 truncate">{task.title}</span><span className="shrink-0 text-xs text-ink-3">{s.name}</span></li>;
}
