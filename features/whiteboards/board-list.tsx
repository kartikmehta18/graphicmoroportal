"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, MoreHorizontal, Pencil, PenTool, Plus, Trash2 } from "lucide-react";
import { NameDialog } from "@/components/shell/name-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button, EmptyState, ErrorNote, IconButton, Spinner } from "@/components/ui/controls";
import { ConfirmDialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { col } from "@/lib/data/core";
import { createBoard, deleteBoard, duplicateBoard, renameBoard } from "@/lib/data/whiteboards";
import { ago } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import { useHref } from "@/lib/nav";
import type { Whiteboard } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { useMinute } from "../time/clock";

type Dlg = { kind: "new" } | { kind: "rename" | "delete"; board: Whiteboard };

export function BoardList() {
  const { wid, uid, isAdmin, person } = useWorkspace();
  const router = useRouter();
  const href = useHref();
  useMinute();
  const { data, loading, error } = useLiveQuery<Whiteboard>(`boards/${wid}/${uid}`, () => col(wid, "boards"));
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const boards = [...data].sort((a, b) => b.updatedAt - a.updatedAt);
  const create = <Button variant="primary" icon={Plus} onClick={() => setDlg({ kind: "new" })}>New whiteboard</Button>;
  return (
    <>
      <PageHeader title="Whiteboards" actions={create} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? <Spinner label="Loading whiteboards" /> : error ? <div className="p-6"><ErrorNote>Whiteboards did not load. Check your connection, then reload.</ErrorNote></div>
          : !boards.length ? <EmptyState icon={PenTool} title="No whiteboards yet" action={create}>Sketch ideas together with sticky notes, shapes, arrows and task cards. Everyone in the workspace can draw at the same time.</EmptyState> : (
            <ul className="mx-auto max-w-4xl divide-y divide-line px-4 py-4 sm:px-6">
              {boards.map((b) => (
                <li key={b.id} className="flex items-center gap-2 rounded-lg hover:bg-sunken">
                  <Link href={href(`whiteboards/${b.id}`)} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-3">
                    <PenTool className="size-4 shrink-0 text-ink-3" aria-hidden />
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{b.name}</span><span className="block truncate text-[13px] text-ink-3">Changed {ago(b.updatedAt)}, made by {b.createdBy === uid ? "you" : person(b.createdBy).name}</span></span>
                    <Avatar person={person(b.createdBy)} />
                  </Link>
                  <Menu label={`Options for ${b.name}`} align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label={`Options for ${b.name}`} className="mr-2" {...p} />}>
                    <MenuItem icon={Pencil} onSelect={() => setDlg({ kind: "rename", board: b })}>Rename</MenuItem>
                    <MenuItem icon={Copy} onSelect={async () => { if (await attempt(duplicateBoard(wid, b.id, `${b.name} copy`))) toast(`${b.name} copied`); }}>Duplicate</MenuItem>
                    {(isAdmin || b.createdBy === uid) && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setDlg({ kind: "delete", board: b })}>Delete</MenuItem></>}
                  </Menu>
                </li>
              ))}
            </ul>
          )}
      </div>
      {dlg?.kind === "new" && <NameDialog title="New whiteboard" submitLabel="Create whiteboard" onClose={() => setDlg(null)} onSubmit={async (name) => router.push(href(`whiteboards/${await createBoard(wid, name)}`))} />}
      {dlg?.kind === "rename" && <NameDialog title="Rename whiteboard" initial={dlg.board.name} submitLabel="Save" onClose={() => setDlg(null)} onSubmit={(name) => renameBoard(wid, dlg.board.id, name)} />}
      {dlg?.kind === "delete" && <ConfirmDialog title={`Delete ${dlg.board.name}?`} confirmLabel="Delete whiteboard" onClose={() => setDlg(null)} onConfirm={() => deleteBoard(wid, dlg.board.id)}>This deletes the board and everything drawn on it for everyone. Tasks linked from it stay. It can’t be undone.</ConfirmDialog>}
    </>
  );
}
