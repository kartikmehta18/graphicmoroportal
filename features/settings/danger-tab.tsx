"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorNote, Field, Input } from "@/components/ui/controls";
import { deleteWorkspace } from "@/lib/data/workspaces";
import { useWorkspace } from "@/lib/workspace-context";
import { ClearData } from "./clear-data";
import { Section } from "./section";

export function DangerTab() {
  return <><ClearData /><DeleteWorkspace /></>;
}

function DeleteWorkspace() {
  const { wid, workspace, tasks, members } = useWorkspace();
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim() === workspace.name.trim();
  const others = members.length - 1;
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteWorkspace(wid, typed);
      router.replace("/start?choose");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The workspace was not deleted. Try again.");
      setBusy(false);
    }
  };
  return (
    <Section title="Delete this workspace" intro={`This permanently deletes ${tasks.length === 1 ? "1 task" : `${tasks.length} tasks`}, all chats, docs, updates, posts and time entries${others > 0 ? `, and removes access for ${others === 1 ? "1 other person" : `${others} other people`}` : ""}. It can’t be undone.`}>
      <form className="max-w-md space-y-4" onSubmit={(e) => { e.preventDefault(); if (matches) void run(); }}>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field label={`Type “${workspace.name}” to confirm`}>{(p) => <Input {...p} value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />}</Field>
        <Button type="submit" variant="danger" busy={busy} disabled={!matches}>Delete workspace</Button>
      </form>
    </Section>
  );
}
