"use client";
import { useMemo, useRef, useState } from "react";
import { attempt } from "@/components/ui/toast";
import { ref } from "@/lib/data/core";
import { changeWidgets } from "@/lib/data/dashboards";
import { useLiveDoc } from "@/lib/live";
import type { Dashboard } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { readWidgets, type Change } from "./model";

/** A dashboard with your own changes shown straight away, while they are being saved. */
export function useDashboard(id: string) {
  const { wid } = useWorkspace();
  const live = useLiveDoc<Dashboard>(`dashboard/${wid}/${id}`, () => ref(wid, "dashboards", id));
  const [pending, setPending] = useState<{ key: number; change: Change }[]>([]);
  const next = useRef(1);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const saved = live.data?.widgets;
  const widgets = useMemo(() => pending.reduce((list, p) => p.change(list), readWidgets(saved)), [saved, pending]);

  const apply = (change: Change): Promise<boolean> => {
    const key = next.current++;
    setPending((p) => [...p, { key, change }]);
    const drop = () => setPending((p) => p.filter((x) => x.key !== key));
    const work = queue.current.then(async () => {
      const ok = !!(await attempt(changeWidgets(wid, id, change).then(() => true)));
      // The saved version arrives a moment after the transaction. Changes are safe to apply twice in the meantime.
      if (ok) setTimeout(drop, 800);
      else drop();
      return ok;
    });
    queue.current = work;
    return work;
  };
  return { dashboard: live.data, loading: live.loading, error: live.error, widgets, apply };
}
