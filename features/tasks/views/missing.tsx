"use client";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState, Spinner } from "@/components/ui/controls";
import { ref } from "@/lib/data/core";
import { useLiveDoc } from "@/lib/live";
import { useHref } from "@/lib/nav";
import { useWorkspace } from "@/lib/workspace-context";

/** Shown while a list or space is not in the loaded data: checks whether it is still on its way or really gone. */
export function Missing({ kind, id }: { kind: "list" | "space"; id: string }) {
  const { wid } = useWorkspace();
  const href = useHref();
  const probe = useLiveDoc<{ id: string }>(`probe/${kind}/${wid}/${id}`, () => ref(wid, kind === "list" ? "lists" : "spaces", id));
  if (probe.loading || probe.data) return <Spinner label={`Loading ${kind}`} />;
  return (
    <>
      <PageHeader title={kind === "list" ? "List not found" : "Space not found"} />
      <EmptyState icon={SearchX} title={`This ${kind} is not here`} action={<Link href={href("today")} className="inline-flex h-9 items-center rounded-lg bg-brand px-3.5 text-sm font-medium text-on-brand hover:bg-brand-hover">Go to Today</Link>}>
        It was deleted, or the link is wrong. Pick another {kind} from the sidebar.
      </EmptyState>
    </>
  );
}
