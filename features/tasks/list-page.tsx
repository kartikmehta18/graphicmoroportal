"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlignLeft, MoreHorizontal, Plus, Settings2 } from "lucide-react";
import { useShell } from "@/components/shell/shell-context";
import { Button, IconButton, Textarea } from "@/components/ui/controls";
import { Dialog, Menu, MenuItem } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { updateList } from "@/lib/data/spaces";
import { useHref } from "@/lib/nav";
import type { TaskList } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { Missing } from "./views/missing";
import { StatusEditor } from "./views/status-editor";
import { TaskViews } from "./views/task-views";

function DescriptionDialog({ list, onClose }: { list: TaskList; onClose: () => void }) {
  const { wid } = useWorkspace();
  const [text, setText] = useState(list.description);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    if (await attempt(updateList(wid, list.id, { description: text.trim() }).then(() => true))) onClose();
    else setBusy(false);
  };
  return (
    <Dialog title={`About ${list.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={save}>Save description</Button></>}>
      <Textarea aria-label="Description" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="What belongs in this list?" />
    </Dialog>
  );
}

export function ListPage() {
  const { lid } = useParams<{ lid: string }>();
  const { lists, spaces, folders } = useWorkspace();
  const { newTask } = useShell();
  const href = useHref();
  const [dlg, setDlg] = useState<"about" | "statuses" | null>(null);
  const list = lists.find((l) => l.id === lid);
  const space = spaces.find((s) => s.id === list?.spaceId);
  if (!list || !space) return <Missing key={lid} kind="list" id={lid} />;
  const folder = folders.find((f) => f.id === list.folderId);
  return (
    <>
      <TaskViews key={lid} scope={{ spaceId: space.id, listId: lid, lists: [list] }} title={list.name}
        eyebrow={<><Link href={href(`s/${space.id}`)} className="hover:text-ink hover:underline">{space.name}</Link>{folder && ` / ${folder.name}`}</>}
        intro={list.description && <p className="shrink-0 px-4 pt-3 text-[13px] whitespace-pre-line text-ink-2 sm:px-6">{list.description}</p>}
        actions={<>
          <Menu label="List options" align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label="List options" {...p} />}>
            <MenuItem icon={AlignLeft} onSelect={() => setDlg("about")}>{list.description ? "Edit description" : "Add description"}</MenuItem>
            <MenuItem icon={Settings2} onSelect={() => setDlg("statuses")}>Edit statuses</MenuItem>
          </Menu>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => newTask({ listId: lid })}>New task</Button>
        </>} />
      {dlg === "about" && <DescriptionDialog list={list} onClose={() => setDlg(null)} />}
      {dlg === "statuses" && <StatusEditor space={space} onClose={() => setDlg(null)} />}
    </>
  );
}
