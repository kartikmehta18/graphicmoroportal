"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Folder as FolderIcon, FolderPlus, List, Plus } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { NameDialog } from "@/components/shell/name-dialog";
import { Button, EmptyState } from "@/components/ui/controls";
import { cn } from "@/lib/cn";
import { createFolder, createList } from "@/lib/data/spaces";
import { useHref } from "@/lib/nav";
import type { Space, Task, TaskList } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { typeOf, useFields } from "@/features/fields/model";
import { isOverdue, useToday } from "./model";

function Progress({ tasks }: { tasks: Task[] }) {
  const { isDone } = useWorkspace();
  const day = useToday();
  const done = tasks.filter(isDone).length;
  const late = tasks.filter((t) => isOverdue(t, day, isDone(t))).length;
  if (!tasks.length) return <span className="ml-auto text-[13px] text-ink-3">No tasks yet</span>;
  return (
    <span className="ml-auto flex shrink-0 items-center gap-3 text-[13px] text-ink-3 tabular-nums">
      {late > 0 && <span className="text-danger">{late} overdue</span>}
      <span>{done} of {tasks.length} done</span>
      <span aria-hidden className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-sunken sm:block"><span className="block h-full rounded-full bg-brand" style={{ width: `${(done / tasks.length) * 100}%` }} /></span>
    </span>
  );
}

export function SpaceOverview({ space, onEditStatuses, onEditFields }: { space: Space; onEditStatuses: () => void; onEditFields: () => void }) {
  const { wid, folders, lists, tasks } = useWorkspace();
  const { fields } = useFields(space.id);
  const href = useHref();
  const [dlg, setDlg] = useState<{ kind: "folder" } | { kind: "list"; folderId: string | null } | null>(null);
  const mine = lists.filter((l) => l.spaceId === space.id);
  const ownFolders = folders.filter((f) => f.spaceId === space.id);
  const top = tasks.filter((t) => t.spaceId === space.id && !t.parentId);
  const known = new Set(ownFolders.map((f) => f.id));
  const loose = mine.filter((l) => !l.folderId || !known.has(l.folderId));

  const row = (l: TaskList, deep = false) => (
    <li key={l.id}>
      <Link href={href(`l/${l.id}`)} className={cn("flex min-h-11 items-center gap-2.5 border-t border-line px-3 hover:bg-canvas", deep && "pl-9")}>
        <List className="size-4 shrink-0 text-ink-3" aria-hidden /><span className="min-w-0 truncate font-medium">{l.name}</span>
        <Progress tasks={top.filter((t) => t.listId === l.id)} /><ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden />
      </Link>
    </li>
  );
  const section = (title: string, action: ReactNode, body: ReactNode) => <section><div className="mb-2 flex flex-wrap items-center gap-2"><h2 className="mr-auto font-display text-base font-semibold">{title}</h2>{action}</div>{body}</section>;
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-5 sm:px-6">
      {section("Lists and folders", <><Button size="sm" icon={FolderPlus} onClick={() => setDlg({ kind: "folder" })}>New folder</Button><Button size="sm" icon={Plus} onClick={() => setDlg({ kind: "list", folderId: null })}>New list</Button></>,
        mine.length || ownFolders.length ? (
          <ul className="overflow-hidden rounded-lg border border-t-0 border-line bg-surface">
            {ownFolders.map((f) => {
              const inside = mine.filter((l) => l.folderId === f.id);
              const ids = new Set(inside.map((l) => l.id));
              return (
                <li key={f.id}>
                  <div className="flex min-h-11 items-center gap-2.5 border-t border-line px-3">
                    <FolderIcon className="size-4 shrink-0 text-ink-3" aria-hidden /><h3 className="min-w-0 truncate font-semibold">{f.name}</h3>
                    <Button size="sm" variant="ghost" icon={Plus} aria-label={`New list in ${f.name}`} onClick={() => setDlg({ kind: "list", folderId: f.id })}>List</Button>
                    {inside.length > 0 && <Progress tasks={top.filter((t) => ids.has(t.listId))} />}
                  </div>
                  {inside.length ? <ul>{inside.map((l) => row(l, true))}</ul> : <p className="border-t border-line py-2.5 pr-3 pl-9 text-[13px] text-ink-3">This folder is empty. Add a list to it.</p>}
                </li>
              );
            })}
            {loose.map((l) => row(l))}
          </ul>
        ) : <EmptyState icon={List} title="No lists yet">Tasks live in lists. Add a list to start planning in {space.name}.</EmptyState>)}
      {section("Statuses", <Button size="sm" onClick={onEditStatuses}>Edit statuses</Button>,
        <ul className="flex flex-wrap gap-x-5 gap-y-2">{space.statuses.map((s) => <li key={s.id} className="flex items-center gap-1.5"><StatusDot status={s} />{s.name}</li>)}</ul>)}
      {section("Custom fields", <Button size="sm" onClick={onEditFields}>{fields.length ? "Edit fields" : "Add field"}</Button>,
        fields.length ? <ul className="flex flex-wrap gap-x-5 gap-y-2">{fields.map((f) => { const Icon = typeOf(f.type).icon; return <li key={f.id} className="flex min-w-0 items-center gap-1.5"><Icon className="size-4 shrink-0 text-ink-3" aria-hidden /><span className="truncate">{f.name}</span></li>; })}</ul>
          : <p className="text-[13px] text-ink-3">Record more about each task here, such as a client, a budget or a shoot date.</p>)}
      {dlg?.kind === "folder" && <NameDialog title="New folder" submitLabel="Create folder" onClose={() => setDlg(null)} onSubmit={(n) => createFolder(wid, space.id, n)} />}
      {dlg?.kind === "list" && <NameDialog title="New list" submitLabel="Create list" onClose={() => setDlg(null)} onSubmit={(n) => createList(wid, { spaceId: space.id, folderId: dlg.folderId, name: n })} />}
    </div>
  );
}
