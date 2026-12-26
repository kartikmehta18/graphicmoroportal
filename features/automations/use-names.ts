import { useMemo } from "react";
import type { Names } from "@/lib/automation/describe";
import { useWorkspace } from "@/lib/workspace-context";

/** Looks up what automations refer to, among the things this person can see. */
export function useNames(): Names {
  const { spaces, lists, members, channels } = useWorkspace();
  return useMemo(() => ({
    space: (id) => spaces.find((s) => s.id === id)?.name ?? null,
    list: (id) => lists.find((l) => l.id === id) ?? null,
    status: (spaceId, id) => spaces.find((s) => s.id === spaceId)?.statuses.find((s) => s.id === id)?.name ?? null,
    person: (id) => members.find((m) => m.id === id)?.name ?? null,
    channel: (id) => channels.find((c) => c.id === id && c.type === "channel") ?? null,
  }), [spaces, lists, members, channels]);
}
