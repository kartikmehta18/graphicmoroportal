"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import { Plus, Settings2 } from "lucide-react";
import { useShell } from "@/components/shell/shell-context";
import { Button } from "@/components/ui/controls";
import { useWorkspace } from "@/lib/workspace-context";
import { FieldsDialog } from "@/features/fields/field-manager";
import { Missing } from "./views/missing";
import { SpaceOverview } from "./views/space-overview";
import { StatusEditor } from "./views/status-editor";
import { TaskViews } from "./views/task-views";

export function SpacePage() {
  const { sid } = useParams<{ sid: string }>();
  const { spaces, lists } = useWorkspace();
  const { newTask } = useShell();
  const [editing, setEditing] = useState<"statuses" | "fields" | null>(null);
  const space = spaces.find((s) => s.id === sid);
  if (!space) return <Missing key={sid} kind="space" id={sid} />;
  const own = lists.filter((l) => l.spaceId === sid);
  return (
    <>
      <TaskViews key={sid} scope={{ spaceId: sid, listId: null, lists: own }}
        title={<span className="flex items-center gap-2"><span aria-hidden className="size-3.5 shrink-0 rounded" style={{ background: space.color }} /><span className="truncate">{space.name}</span></span>}
        overview={<SpaceOverview space={space} onEditStatuses={() => setEditing("statuses")} onEditFields={() => setEditing("fields")} />}
        actions={<>
          <Button size="sm" variant="ghost" icon={Settings2} aria-label="Edit statuses" title="Edit statuses" onClick={() => setEditing("statuses")}><span className="hidden sm:inline">Statuses</span></Button>
          <Button size="sm" variant="primary" icon={Plus} disabled={!own.length} onClick={() => newTask({ listId: own[0]?.id })}>New task</Button>
        </>} />
      {editing === "statuses" && <StatusEditor space={space} onClose={() => setEditing(null)} />}
      {editing === "fields" && <FieldsDialog spaceId={sid} onClose={() => setEditing(null)} />}
    </>
  );
}
