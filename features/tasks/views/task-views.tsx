"use client";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarDays, ChartNoAxesGantt, Columns3, LayoutList, PanelsTopLeft } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, EmptyState, Spinner, Tabs } from "@/components/ui/controls";
import { setParam } from "@/lib/nav";
import { useWorkspace } from "@/lib/workspace-context";
import { fieldBy, FIELD, useFields } from "@/features/fields/model";
import { ExportButton, ShownFieldsPicker, useShownFields } from "@/features/fields/view-tools";
import { BoardView } from "./board-view";
import { CalendarView } from "./calendar-view";
import { FilterBar } from "./filter-bar";
import { ListView } from "./list-view";
import { filterCount, NO_FILTERS, useTaskRows, useToday, type GroupBy, type Scope, type View, type ViewProps } from "./model";
import { TimelineView } from "./timeline-view";

const ITEMS = [
  { id: "overview" as View, label: "Overview", icon: PanelsTopLeft },
  { id: "list" as View, label: "List", icon: LayoutList },
  { id: "board" as View, label: "Board", icon: Columns3 },
  { id: "calendar" as View, label: "Calendar", icon: CalendarDays },
  { id: "timeline" as View, label: "Timeline", icon: ChartNoAxesGantt },
];

/** Page frame with the view switcher and filters. Render it with a key per list or space so filters start fresh. */
export function TaskViews({ scope: place, title, eyebrow, actions, intro, overview }: { scope: Scope; title: ReactNode; eyebrow?: ReactNode; actions?: ReactNode; intro?: ReactNode; overview?: ReactNode }) {
  const { wid, spaces, tasksLoading } = useWorkspace();
  const { fields } = useFields(place.spaceId);
  const scope: Scope = { ...place, fields };
  const day = useToday();
  const [picked, setFilters] = useState(NO_FILTERS);
  const [group, setBy] = useState<GroupBy>("status");
  // A field can be deleted, or moved to another space, while the view is sorted or grouped by it.
  const gone = (id: string) => id.startsWith(FIELD) && !fieldBy(fields, id);
  const filters = gone(picked.sort) ? { ...picked, sort: NO_FILTERS.sort } : picked;
  const by = gone(group) ? "status" : group;
  const { rows, subsOf, total, tags } = useTaskRows(scope, filters, day);
  const items = overview ? ITEMS : ITEMS.slice(1);
  const asked = useSearchParams().get("view");
  const view = items.find((i) => i.id === asked)?.id ?? items[0].id;
  const layout = view === "board" ? "board" : "list";
  const { shown, toggle } = useShownFields(`${wid}/${scope.listId ?? scope.spaceId}`, layout, fields);
  const name = scope.listId ? scope.lists[0]?.name : spaces.find((s) => s.id === scope.spaceId)?.name;
  const props: ViewProps = { scope, rows, subsOf, filters, setFilters, day, shown };
  const nothing = !rows.length && total > 0 && filterCount(filters) > 0;
  return (
    <>
      <PageHeader title={title} eyebrow={eyebrow} actions={actions}>
        <Tabs label="View" value={view} items={items} onChange={(v) => setParam("view", v === items[0].id ? null : v, "replace")} />
        {view !== "overview" && <FilterBar filters={filters} onChange={setFilters} tags={tags} group={view === "list" ? by : undefined} onGroup={setBy} fields={fields}>
          {(view === "list" || view === "board") && <ShownFieldsPicker view={layout} spaceId={scope.spaceId} fields={fields} shown={shown} onToggle={toggle} />}
          <ExportButton name={name ?? "Tasks"} rows={rows} subsOf={subsOf} fields={fields} />
        </FilterBar>}
      </PageHeader>
      {view !== "overview" && intro}
      {tasksLoading ? <Spinner label="Loading tasks" />
        : view === "overview" ? <div className="relative min-h-0 flex-1 overflow-y-auto">{overview}</div>
        : nothing ? <EmptyState title="No tasks match these filters" action={<Button onClick={() => setFilters({ ...NO_FILTERS, sort: filters.sort })}>Clear filters</Button>}>{total} task{total === 1 ? " is" : "s are"} hidden. Change or clear the filters to see more.</EmptyState>
        : view === "board" ? <BoardView {...props} />
        : view === "calendar" ? <CalendarView {...props} />
        : view === "timeline" ? <TimelineView {...props} />
        : <ListView {...props} by={by} />}
    </>
  );
}
