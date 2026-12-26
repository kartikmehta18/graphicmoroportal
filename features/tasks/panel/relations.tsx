"use client";
import { useState } from "react";
import { ExternalLink, Search, X } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { Button, Field, IconButton, Input } from "@/components/ui/controls";
import { MenuItem, Popover, useClosePopover } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { shortId } from "@/lib/data/core";
import { updateTask } from "@/lib/data/tasks";
import { openTask } from "@/lib/nav";
import type { Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { quote, waitsOn, webUrl } from "./helpers";
import { Section } from "./parts";

export function Links({ task }: { task: Task }) {
  const { wid } = useWorkspace();
  const save = (links: Task["links"], activity: string) => attempt(updateTask(wid, task.id, { links }, activity).then(() => true));
  return (
    <Section title="Links" action={
      <Popover label="Add a link" align="end" className="w-80 p-3" trigger={(p) => <Button size="sm" variant="ghost" {...p}>Add link</Button>}>
        <LinkForm onAdd={(title, url) => save([...task.links, { id: shortId(), title, url }], `added the link ${quote(title)}`)} />
      </Popover>
    }>
      <ul>
        {task.links.map((l) => {
          const url = webUrl(l.url);
          return (
            <li key={l.id} className="-mx-1.5 flex min-h-8 items-center gap-2 rounded-lg px-1.5 text-sm hover:bg-sunken">
              <ExternalLink className="size-4 shrink-0 text-ink-3" aria-hidden />
              {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate font-medium text-brand-ink hover:underline pointer-coarse:py-1">{l.title}</a> : <span className="min-w-0 truncate">{l.title} (address not valid)</span>}
              {url && <span className="min-w-0 flex-1 truncate text-xs text-ink-3">{new URL(url).hostname}</span>}
              <IconButton icon={X} label={`Remove link ${l.title}`} className="ml-auto size-7" onClick={() => void save(task.links.filter((x) => x.id !== l.id), `removed the link ${quote(l.title)}`)} />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
function LinkForm({ onAdd }: { onAdd: (title: string, url: string) => Promise<unknown> }) {
  const close = useClosePopover();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    const ok = webUrl(url);
    if (!ok) return setError("Enter a full web address, such as https://example.com/brief.");
    if (await onAdd(title.trim() || new URL(ok).hostname, ok)) close();
  };
  return (
    <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Field label="Web address" error={error}>{(p) => <Input {...p} data-autofocus type="url" inputMode="url" placeholder="https://" maxLength={2000} value={url} onChange={(e) => { setUrl(e.target.value); setError(null); }} />}</Field>
      <Field label="Name (optional)">{(p) => <Input {...p} maxLength={120} placeholder="Launch brief" value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Button type="submit" size="sm" variant="primary" className="w-full" disabled={!url.trim()}>Save link</Button>
    </form>
  );
}

export function Dependencies({ task }: { task: Task }) {
  const { wid, tasks, isDone } = useWorkspace();
  const blockers = tasks.filter((t) => task.blockedBy.includes(t.id));
  const waiting = tasks.filter((t) => t.blockedBy.includes(task.id));
  const open = blockers.filter((t) => !isDone(t)).length;
  // Writing from `blockers` also drops ids of tasks that were deleted.
  const save = (next: Task[], activity: string) => void attempt(updateTask(wid, task.id, { blockedBy: next.map((t) => t.id) }, activity));
  return (
    <Section title="Waiting for" note={blockers.length ? (open ? `${open} still open` : "All finished") : undefined} action={
      <Popover label="Add a task this one waits for" align="end" className="w-80" trigger={(p) => <Button size="sm" variant="ghost" {...p}>Add task</Button>}>
        <BlockerPicker task={task} onPick={(t) => save([...blockers, t], `made this wait for ${quote(t.title)}`)} />
      </Popover>
    }>
      <ul>{blockers.map((t) => <Related key={t.id} task={t} onRemove={() => save(blockers.filter((x) => x.id !== t.id), `stopped waiting for ${quote(t.title)}`)} />)}</ul>
      {waiting.length > 0 && (
        <>
          <h4 className="mt-2 text-[13px] font-medium text-ink-2">Holding up</h4>
          <ul>{waiting.map((t) => <Related key={t.id} task={t} />)}</ul>
        </>
      )}
    </Section>
  );
}
function Related({ task, onRemove }: { task: Task; onRemove?: () => void }) {
  const { statusOf } = useWorkspace();
  const s = statusOf(task);
  return (
    <li className="-mx-1.5 flex min-h-8 items-center gap-2 rounded-lg px-1.5 text-sm hover:bg-sunken">
      <StatusDot status={s} />
      <button type="button" className="min-w-0 flex-1 truncate py-1 text-left hover:underline" onClick={() => openTask(task.id)}>{task.title}</button>
      <span className="shrink-0 text-xs text-ink-3">{s.name}</span>
      {onRemove && <IconButton icon={X} label={`Stop waiting for ${task.title}`} className="size-7" onClick={onRemove} />}
    </li>
  );
}
function BlockerPicker({ task, onPick }: { task: Task; onPick: (t: Task) => void }) {
  const { tasks, lists, statusOf, isDone } = useWorkspace();
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = tasks.filter((t) => t.id !== task.id && !task.blockedBy.includes(t.id) && (words.length ? words.every((w) => t.title.toLowerCase().includes(w)) : t.listId === task.listId && !isDone(t))).slice(0, 8);
  return (
    <>
      <label className="flex items-center gap-2 border-b border-line px-2.5 pt-1 pb-2">
        <Search className="size-4 text-ink-3" aria-hidden />
        <input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a task" placeholder="Find a task" className="w-full bg-transparent text-sm outline-none" />
      </label>
      <div className="pt-1">
        {found.map((t) => {
          const loop = waitsOn(tasks, t.id, task.id);
          return (
            <MenuItem key={t.id} disabled={loop} before={<StatusDot status={statusOf(t)} />} onSelect={() => onPick(t)}>
              {t.title}<span className="block truncate text-xs text-ink-3">{loop ? "Already waits for this task" : lists.find((l) => l.id === t.listId)?.name}</span>
            </MenuItem>
          );
        })}
        {!found.length && <p className="p-3 text-center text-[13px] text-ink-3">{words.length ? `No other task matches “${q}”.` : "Type to search every list."}</p>}
      </div>
    </>
  );
}
