"use client";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { limit, orderBy, query } from "firebase/firestore";
import { CalendarClock, FileText, Hash, List, Plus, Search, User } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { Dialog } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { col } from "@/lib/data/core";
import { useLiveQuery } from "@/lib/live";
import { openTask, useHref } from "@/lib/nav";
import type { Doc, Post } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { useShell } from "./shell-context";

interface Hit { key: string; icon: ReactNode; label: string; hint: string; run: () => void }
const I = "size-4 shrink-0 text-ink-3";

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const { wid, uid, tasks, lists, channels, members, statusOf, isDone } = useWorkspace();
  const { newTask } = useShell();
  const router = useRouter();
  const href = useHref();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const docs = useLiveQuery<Doc>(`search-docs/${wid}`, () => query(col(wid, "docs"), orderBy("updatedAt", "desc"), limit(300)));
  const posts = useLiveQuery<Post>(`search-posts/${wid}`, () => query(col(wid, "posts"), orderBy("updatedAt", "desc"), limit(300)));

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (s: string) => words.every((w) => s.toLowerCase().includes(w));
  const listName = (id: string) => lists.find((l) => l.id === id)?.name ?? "";
  const go = (p: string) => () => router.push(href(p));
  const pool = words.length ? tasks.filter((t) => match(`${t.title} ${t.tags.join(" ")}`)) : tasks.filter((t) => t.assigneeIds.includes(uid) && !isDone(t));
  const hits: Hit[] = [
    ...[...pool].sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || b.updatedAt - a.updatedAt).slice(0, 8)
      .map((t) => ({ key: t.id, icon: <StatusDot status={statusOf(t)} />, label: t.title, hint: listName(t.listId), run: () => openTask(t.id) })),
    ...(words.length ? [
      ...lists.filter((l) => match(l.name)).slice(0, 4).map((l) => ({ key: l.id, icon: <List className={I} aria-hidden />, label: l.name, hint: "List", run: go(`l/${l.id}`) })),
      ...channels.filter((c) => c.type === "channel" && match(c.name)).slice(0, 4).map((c) => ({ key: c.id, icon: <Hash className={I} aria-hidden />, label: c.name, hint: "Channel", run: go(`chat/${c.id}`) })),
      ...docs.data.filter((d) => match(d.title)).slice(0, 4).map((d) => ({ key: d.id, icon: <FileText className={I} aria-hidden />, label: d.title || "Untitled", hint: "Doc", run: go(`docs/${d.id}`) })),
      ...posts.data.filter((p) => match(p.title)).slice(0, 4).map((p) => ({ key: p.id, icon: <CalendarClock className={I} aria-hidden />, label: p.title, hint: "Post", run: go(`planner?post=${p.id}`) })),
      ...members.filter((m) => m.id !== uid && match(`${m.name} ${m.email}`)).slice(0, 4).map((m) => ({ key: m.id, icon: <User className={I} aria-hidden />, label: m.name, hint: "Message", run: go(`chat?dm=${m.id}`) })),
      { key: "new", icon: <Plus className={I} aria-hidden />, label: `Create task “${q.trim()}”`, hint: "", run: () => newTask({ title: q.trim() }) },
    ] : []),
  ];
  const pick = (h?: Hit) => { if (h) { onClose(); h.run(); } };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % Math.max(1, hits.length)); }
    if (e.key === "Enter") { e.preventDefault(); pick(hits[at]); }
  };
  return (
    <Dialog title="Search" hideTitle width="max-w-xl" onClose={onClose}>
      <label className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Search className="size-5 text-ink-3" aria-hidden />
        <input data-autofocus role="combobox" aria-expanded aria-controls="search-hits" aria-activedescendant={hits[at] ? `hit-${at}` : undefined} aria-label="Search the workspace" value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={onKeyDown} placeholder="Search tasks, docs, posts and people" className="w-full bg-transparent text-base outline-none" />
      </label>
      <ul id="search-hits" role="listbox" aria-label="Results" className="max-h-96 overflow-y-auto p-2">
        {!words.length && <li role="presentation" className="px-2 pb-1 text-xs text-ink-3">{hits.length ? "Your open tasks" : "Type to search. You have no open tasks."}</li>}
        {hits.map((h, i) => (
          <li key={h.key} id={`hit-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => pick(h)} className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2", i === at && "bg-sunken")}>
            {h.icon}<span className="min-w-0 flex-1 truncate">{h.label}</span><span className="shrink-0 text-xs text-ink-3">{h.hint}</span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
