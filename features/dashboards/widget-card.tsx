"use client";
import { useState, type ReactNode } from "react";
import { ChartNoAxesColumn, Table2, Unlink } from "lucide-react";
import { StatusDot } from "@/components/pickers";
import { AvatarStack } from "@/components/ui/avatar";
import { IconButton, Spinner } from "@/components/ui/controls";
import { cn } from "@/lib/cn";
import { dayLabel, toDay } from "@/lib/dates";
import { openTask } from "@/lib/nav";
import type { Day, Task, Widget } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import type { TableData } from "../reports/charts";

export interface WidgetProps {
  widget: Widget;
  /** Move, size and settings buttons. Only while editing. */
  tools?: ReactNode;
  day: Day;
  show: (title: string, tasks: Task[]) => void;
  setConfig: (patch: Widget["config"]) => void;
}

/** Frame around every widget. The body scrolls, so a widget keeps the size people gave it. */
export function WidgetCard({ widget, tools, note, table, empty, missing, failed, loading, children }: Pick<WidgetProps, "widget" | "tools"> & {
  note?: ReactNode; /** The same numbers as the chart, for reading exactly. */ table?: TableData; empty?: ReactNode; missing?: string | null; failed?: boolean; loading?: boolean; children?: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  const chart = table && !empty && !missing && !failed && !loading;
  const problem = missing ?? (failed ? "This did not load. Check your connection, then reload." : null);
  return (
    <section aria-label={widget.title} className="flex h-full min-h-0 min-w-0 flex-col rounded-xl border border-line bg-surface">
      <div className="flex shrink-0 items-start gap-2 px-4 pt-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm leading-snug font-semibold" title={widget.title}>{widget.title}</h2>
          {note && !problem && <p className="truncate text-xs text-ink-3" title={typeof note === "string" ? note : undefined}>{note}</p>}
        </div>
        {chart && !tools && <IconButton icon={asTable ? ChartNoAxesColumn : Table2} label={asTable ? `Show ${widget.title} as a chart` : `Show ${widget.title} as a table`} className="-mt-1 -mr-2" onClick={() => setAsTable(!asTable)} />}
        {tools}
      </div>
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pt-2 pb-3">
        {problem ? <p className="flex items-start gap-2 text-[13px] text-ink-2"><Unlink className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden /><span>{problem}{missing && " Choose Edit, then open this widget’s settings to pick another."}</span></p>
          : loading ? <Spinner /> : empty ? <p className="text-[13px] text-ink-3">{empty}</p>
          : chart && asTable ? <DataTable title={widget.title} table={table} /> : children}
      </div>
    </section>
  );
}
function DataTable({ title, table }: { title: string; table: TableData }) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <caption className="sr-only">{title}</caption>
      <thead><tr>{table.head.map((h, i) => <th key={h} scope="col" className={cn("border-b border-line py-1.5 font-medium text-ink-3", i ? "pl-3 text-right" : "text-left")}>{h}</th>)}</tr></thead>
      <tbody>{table.rows.map((r, i) => <tr key={i} className="border-b border-line last:border-0">{r.map((c, j) => (j ? <td key={j} className="py-1.5 pl-3 text-right tabular-nums">{c}</td> : <th key={j} scope="row" className="py-1.5 text-left font-normal">{c}</th>))}</tr>)}</tbody>
    </table>
  );
}

export function TaskRows({ tasks, day, onOpen }: { tasks: Task[]; day: Day; onOpen?: () => void }) {
  const { lists, person, statusOf, isDone } = useWorkspace();
  return (
    <ul className="-mx-2">
      {tasks.map((t) => {
        const done = isDone(t);
        const late = !done && !!t.dueDate && t.dueDate < day;
        return (
          <li key={t.id}>
            <button type="button" onClick={() => { onOpen?.(); openTask(t.id); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-sunken">
              <StatusDot status={statusOf(t)} /><span className="sr-only">{statusOf(t).name}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{t.title}</span><span className="block truncate text-xs text-ink-3">{lists.find((l) => l.id === t.listId)?.name ?? "No list"}{done && t.completedAt ? `, finished ${dayLabel(toDay(t.completedAt))}` : ""}</span></span>
              {t.dueDate && !done && <span className={cn("shrink-0 text-xs", late ? "font-medium text-danger" : "text-ink-3")}>{late && <span className="sr-only">Overdue, </span>}{dayLabel(t.dueDate)}</span>}
              {t.assigneeIds.length > 0 && <AvatarStack people={t.assigneeIds.map(person)} max={2} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
