"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, LayoutDashboard, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { NameDialog } from "@/components/shell/name-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button, EmptyState, ErrorNote, Field, IconButton, Input, Select, Spinner } from "@/components/ui/controls";
import { ConfirmDialog, Dialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { col } from "@/lib/data/core";
import { createDashboard, deleteDashboard, renameDashboard } from "@/lib/data/dashboards";
import { useLiveQuery } from "@/lib/live";
import { useHref } from "@/lib/nav";
import type { Dashboard } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { count } from "../reports/report-data";
import { LAYOUTS, readWidgets, WIDGETS } from "./model";

type Dlg = { kind: "new" } | { kind: "rename" | "delete"; board: Dashboard };

export function DashboardList() {
  const { wid, uid, isAdmin, person } = useWorkspace();
  const router = useRouter();
  const href = useHref();
  const { data, loading, error } = useLiveQuery<Dashboard>(`dashboards/${wid}/${uid}`, () => col(wid, "dashboards"));
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const boards = [...data].sort((a, b) => a.name.localeCompare(b.name));
  const create = <Button variant="primary" icon={Plus} onClick={() => setDlg({ kind: "new" })}>New dashboard</Button>;
  return (
    <>
      <PageHeader title="Dashboards" actions={create} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? <Spinner label="Loading dashboards" /> : error ? <div className="p-6"><ErrorNote>Dashboards did not load. Check your connection, then reload.</ErrorNote></div>
          : !boards.length ? <EmptyState icon={LayoutDashboard} title="No dashboards yet" action={create}>Put the numbers, task lists and charts you check every day on one page. Start from a layout or a blank page.</EmptyState> : (
            <ul className="mx-auto max-w-4xl divide-y divide-line px-4 py-4 sm:px-6">
              {boards.map((b) => {
                const widgets = readWidgets(b.widgets);
                const kinds = [...new Set(widgets.map((w) => WIDGETS[w.type].label.toLowerCase()))];
                return (
                  <li key={b.id} className="flex items-center gap-2 rounded-lg hover:bg-sunken">
                    <Link href={href(`dashboards/${b.id}`)} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-3">
                      <LayoutDashboard className="size-4 shrink-0 text-ink-3" aria-hidden />
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{b.name}</span><span className="block truncate text-[13px] text-ink-3">{widgets.length ? `${count(widgets.length, "widget")}: ${kinds.join(", ")}` : "Empty"}</span></span>
                      <Avatar person={person(b.createdBy)} />
                    </Link>
                    <Menu label={`Options for ${b.name}`} align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label={`Options for ${b.name}`} className="mr-2" {...p} />}>
                      <MenuItem icon={Pencil} onSelect={() => setDlg({ kind: "rename", board: b })}>Rename</MenuItem>
                      <MenuItem icon={Copy} onSelect={() => void attempt(createDashboard(wid, `${b.name} copy`, widgets))}>Duplicate</MenuItem>
                      {(isAdmin || b.createdBy === uid) && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setDlg({ kind: "delete", board: b })}>Delete</MenuItem></>}
                    </Menu>
                  </li>
                );
              })}
            </ul>
          )}
      </div>
      {dlg?.kind === "new" && <NewDashboard onClose={() => setDlg(null)} onDone={(id) => { setDlg(null); router.push(href(`dashboards/${id}`)); }} />}
      {dlg?.kind === "rename" && <NameDialog title="Rename dashboard" initial={dlg.board.name} submitLabel="Save" onClose={() => setDlg(null)} onSubmit={(name) => renameDashboard(wid, dlg.board.id, name)} />}
      {dlg?.kind === "delete" && <ConfirmDialog title={`Delete ${dlg.board.name}?`} confirmLabel="Delete dashboard" onClose={() => setDlg(null)} onConfirm={() => deleteDashboard(wid, dlg.board.id)}>This removes the dashboard for everyone. The tasks, goals and posts it shows stay where they are. It can’t be undone.</ConfirmDialog>}
    </>
  );
}

function NewDashboard({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const { wid, spaces } = useWorkspace();
  const [name, setName] = useState("");
  const [layout, setLayout] = useState("team");
  const [spaceId, setSpace] = useState("");
  const [busy, setBusy] = useState(false);
  const picked = LAYOUTS.find((l) => l.id === layout);
  const save = async () => {
    setBusy(true);
    const id = await attempt(createDashboard(wid, name.trim() || picked?.label || "New dashboard", picked?.build(spaceId) ?? []));
    if (id) onDone(id);
    else setBusy(false);
  };
  const options = [...LAYOUTS, { id: "", label: "Blank", about: "Add your own widgets one by one." }];
  return (
    <Dialog title="New dashboard" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Name">{(p) => <Input {...p} data-autofocus maxLength={80} placeholder={picked?.label ?? "New dashboard"} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Start from</legend>
          {options.map((o) => (
            <label key={o.id} className={cn("flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 has-focus-visible:ring-2 has-focus-visible:ring-brand", layout === o.id ? "bg-sun-soft text-sun-ink" : "hover:bg-sunken")}>
              <input type="radio" name="layout" className="mt-1 accent-brand" checked={layout === o.id} onChange={() => setLayout(o.id)} />
              <span><span className="block text-sm font-medium">{o.label}</span><span className={cn("block text-[13px]", layout !== o.id && "text-ink-3")}>{o.about}</span></span>
            </label>
          ))}
        </fieldset>
        {picked && spaces.length > 1 && <Field label="Which work">{(p) => <Select {...p} value={spaceId} onChange={(e) => setSpace(e.target.value)}><option value="">All spaces</option>{spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Create dashboard</Button></div>
      </form>
    </Dialog>
  );
}
