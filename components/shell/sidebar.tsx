"use client";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, ClipboardList, LayoutDashboard, PenTool, Target, Zap, CalendarClock, ChevronDown, ChevronRight, Clock, FileText, Folder as FolderIcon, Inbox, List, LogOut, MessagesSquare, Moon, MoreHorizontal, Pencil, Plus, Search, Settings, Sun, Sunrise, Trash2, UserPlus, SunMedium, Layers, LayoutTemplate, type LucideIcon } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { LogoMark } from "@/components/ui/logo";
import { Button } from "@/components/ui/controls";
import { ConfirmDialog, Dialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { NewListDialog } from "@/features/templates/new-list-dialog";
import { SaveTemplateDialog } from "@/features/templates/save-template-dialog";
import { signOut } from "@/lib/auth-context";
import { cn } from "@/lib/cn";
import { APP_NAME, COLORS } from "@/lib/constants";
import { createFolder, createSpace, deleteFolder, deleteList, deleteSpace, othersTasks, updateFolder, updateList, updateSpace } from "@/lib/data/spaces";
import { useHref } from "@/lib/nav";
import type { Folder, Space, TaskList } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { NameDialog } from "./name-dialog";
import { useShell } from "./shell-context";

const ROW = "flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13.5px]";
const TINY = "inline-flex size-6 shrink-0 items-center justify-center rounded-md text-rail-ink-2 hover:bg-rail-hover hover:text-rail-ink";

const TOOLS: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "goals", label: "Goals", icon: Target },
  { to: "dashboards", label: "Dashboards", icon: LayoutDashboard },
  { to: "whiteboards", label: "Whiteboards", icon: PenTool },
  { to: "forms", label: "Forms", icon: ClipboardList },
  { to: "automations", label: "Automations", icon: Zap },
];

function Row({ href, active, children, after }: { href: string; active: boolean; children: ReactNode; after?: ReactNode }) {
  return (
    <div className={cn("group flex items-center rounded-lg pr-1", active ? "bg-rail-2 font-medium text-rail-ink shadow-card" : "text-rail-ink-2 hover:bg-rail-hover hover:text-rail-ink")}>
      <Link href={href} aria-current={active ? "page" : undefined} className={ROW}>{children}</Link>{after}
    </div>
  );
}
const Count = ({ n, label }: { n: number; label: string }) => n > 0 ? <span aria-label={`${n} ${label}`} className="ml-auto min-w-5 rounded-full bg-sun px-1.5 text-center text-[11px] leading-5 font-bold text-[#2b1b00]">{n > 99 ? "99+" : n}</span> : null;

function useTheme() {
  const theme = useSyncExternalStore(
    (cb) => { const o = new MutationObserver(cb); o.observe(document.documentElement, { attributeFilter: ["data-theme"] }); return () => o.disconnect(); },
    () => document.documentElement.dataset.theme ?? "light", () => "light");
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("gm-theme", next); } catch { /* private mode: the choice lasts for this visit */ }
  };
  return { theme, toggle };
}

type Dlg =
  | { kind: "space" } | { kind: "folder" | "list"; spaceId: string; folderId: string | null }
  | { kind: "rename"; what: "space" | "folder" | "list"; id: string; name: string; color?: string }
  | { kind: "template"; id: string; name: string }
  | { kind: "delete"; what: "space" | "folder" | "list"; id: string; name: string };

export function Sidebar() {
  const { workspace, wid, uid, person, isAdmin, mayDelete, notifications, channels, isUnread, spaces, folders, lists, tasks, isDone } = useWorkspace();
  const { openSearch, newTask } = useShell();
  const { theme, toggle } = useTheme();
  const path = usePathname();
  const router = useRouter();
  const href = useHref();
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const unread = notifications.filter((n) => !n.read).length;
  const chats = channels.filter(isUnread).length;
  const at = (p: string) => path === href(p) || path.startsWith(`${href(p)}/`);
  const nav: { to: string; label: string; icon: LucideIcon; count?: number; countLabel?: string }[] = [
    { to: "today", label: "Today", icon: SunMedium },
    { to: "inbox", label: "Inbox", icon: Inbox, count: unread, countLabel: "unread" },
    { to: "updates", label: "Daily updates", icon: Sunrise },
    { to: "chat", label: "Chat", icon: MessagesSquare, count: chats, countLabel: "conversations with new messages" },
    { to: "planner", label: "Post planner", icon: CalendarClock },
    { to: "docs", label: "Docs", icon: FileText },
    { to: "time", label: "Time", icon: Clock },
    { to: "reports", label: "Reports", icon: BarChart3 },
  ];
  const open = new Map<string, number>();
  tasks.forEach((t) => { if (!t.parentId && !isDone(t)) open.set(t.listId, (open.get(t.listId) ?? 0) + 1); });
  /** Tasks in a list or space that only an admin may delete. */
  const othersIn = (d: { what: string; id: string }) => (isAdmin || d.what === "folder" ? 0 : inside(d).filter((t) => t.createdBy !== uid).length);
  const inside = (d: { what: string; id: string }) => tasks.filter((t) => (d.what === "space" ? t.spaceId : t.listId) === d.id);

  const more = (label: string, items: ReactNode) => (
    <Menu label={label} align="start" trigger={(p) => <button type="button" {...p} aria-label={label} className={cn(TINY, "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100")}><MoreHorizontal className="size-4" aria-hidden /></button>}>{items}</Menu>
  );
  const listRow = (l: TaskList, deep: boolean) => (
    <li key={l.id} className={deep ? "pl-4" : undefined}>
      <Row href={href(`l/${l.id}`)} active={at(`l/${l.id}`)} after={more(`Options for ${l.name}`, <>
        <MenuItem icon={Plus} onSelect={() => newTask({ listId: l.id })}>New task</MenuItem>
        <MenuItem icon={Pencil} onSelect={() => setDlg({ kind: "rename", what: "list", id: l.id, name: l.name })}>Rename</MenuItem>
        <MenuItem icon={LayoutTemplate} onSelect={() => setDlg({ kind: "template", id: l.id, name: l.name })}>Save as template</MenuItem>
        {mayDelete(l) && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setDlg({ kind: "delete", what: "list", id: l.id, name: l.name })}>Delete list</MenuItem></>}
      </>)}>
        <List className="size-4 shrink-0 opacity-70" aria-hidden /><span className="truncate">{l.name}</span>
        {!!open.get(l.id) && <span className="ml-auto text-xs tabular-nums opacity-70" aria-label={`${open.get(l.id)} open tasks`}>{open.get(l.id)}</span>}
      </Row>
    </li>
  );
  const folderRow = (f: Folder) => {
    const isOpen = !closed[f.id];
    return (
      <li key={f.id}>
        <div className="group flex items-center rounded-lg pr-1 text-rail-ink-2 hover:bg-rail-hover hover:text-rail-ink">
          <button type="button" aria-expanded={isOpen} className={ROW} onClick={() => setClosed({ ...closed, [f.id]: isOpen })}>
            <FolderIcon className="size-4 shrink-0 opacity-70" aria-hidden /><span className="truncate">{f.name}</span>{isOpen ? <ChevronDown className="size-3.5 opacity-60" aria-hidden /> : <ChevronRight className="size-3.5 opacity-60" aria-hidden />}
          </button>
          {more(`Options for ${f.name}`, <>
            <MenuItem icon={Plus} onSelect={() => setDlg({ kind: "list", spaceId: f.spaceId, folderId: f.id })}>New list</MenuItem>
            <MenuItem icon={Pencil} onSelect={() => setDlg({ kind: "rename", what: "folder", id: f.id, name: f.name })}>Rename</MenuItem>
            {mayDelete(f) && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setDlg({ kind: "delete", what: "folder", id: f.id, name: f.name })}>Delete folder</MenuItem></>}
          </>)}
        </div>
        {isOpen && <ul>{lists.filter((l) => l.folderId === f.id).map((l) => listRow(l, true))}</ul>}
      </li>
    );
  };
  const spaceRow = (s: Space) => {
    const isOpen = !closed[s.id];
    return (
      <li key={s.id}>
        <Row href={href(`s/${s.id}`)} active={at(`s/${s.id}`)} after={<>
          {more(`Options for ${s.name}`, <>
            <MenuItem icon={List} onSelect={() => setDlg({ kind: "list", spaceId: s.id, folderId: null })}>New list</MenuItem>
            <MenuItem icon={FolderIcon} onSelect={() => setDlg({ kind: "folder", spaceId: s.id, folderId: null })}>New folder</MenuItem>
            <MenuItem icon={Pencil} onSelect={() => setDlg({ kind: "rename", what: "space", id: s.id, name: s.name, color: s.color })}>Rename or recolor</MenuItem>
            {mayDelete(s) && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setDlg({ kind: "delete", what: "space", id: s.id, name: s.name })}>Delete space</MenuItem></>}
          </>)}
          <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "Collapse" : "Expand"} ${s.name}`} className={TINY} onClick={() => setClosed({ ...closed, [s.id]: isOpen })}>{isOpen ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}</button>
        </>}>
          <span className="size-3 shrink-0 rounded-[4px] ring-1 ring-black/10 dark:ring-white/25" style={{ background: s.color }} aria-hidden /><span className="truncate font-medium text-rail-ink">{s.name}</span>
        </Row>
        {isOpen && <ul className="pl-3">{folders.filter((f) => f.spaceId === s.id).map(folderRow)}{lists.filter((l) => l.spaceId === s.id && !l.folderId).map((l) => listRow(l, false))}</ul>}
      </li>
    );
  };

  return (
    <nav aria-label="Workspace" className="flex h-full flex-col bg-rail text-rail-ink">
      <div className="px-2 pt-3">
        <Menu label="Workspace menu" wrapperClassName="w-full" className="w-60" trigger={(p) => (
          <button type="button" {...p} className="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-rail-hover">
            <LogoMark className="size-8 shrink-0" />
            <span className="min-w-0 flex-1"><span className="block truncate font-display leading-tight font-semibold">{workspace.name}</span><span className="block text-xs text-rail-ink-2">{APP_NAME}</span></span>
            <ChevronDown className="size-4 text-rail-ink-2" aria-hidden />
          </button>
        )}>
          {isAdmin && <MenuItem icon={UserPlus} onSelect={() => router.push(`${href("settings")}?tab=people`)}>Invite people</MenuItem>}
          <MenuItem icon={Settings} onSelect={() => router.push(href("settings"))}>Settings</MenuItem>
          <MenuItem icon={Layers} onSelect={() => router.push("/start?choose")}>Switch workspace</MenuItem>
        </Menu>
        <div className="mt-2 flex gap-1.5">
          <button type="button" onClick={openSearch} className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg bg-rail-hover px-2.5 text-[13px] text-rail-ink-2 hover:bg-rail-2 hover:text-rail-ink"><Search className="size-4" aria-hidden />Search<kbd className="ml-auto font-sans text-xs opacity-70">Ctrl K</kbd></button>
          <button type="button" onClick={() => newTask()} aria-label="New task" title="New task" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sun text-[#2b1b00] hover:brightness-110"><Plus className="size-5" aria-hidden /></button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-3">
        <ul className="space-y-px">
          {nav.map(({ to, label, icon: Icon, count = 0, countLabel = "" }) => <li key={to}><Row href={href(to)} active={at(to)}><Icon className="size-4 shrink-0" aria-hidden />{label}<Count n={count} label={countLabel} /></Row></li>)}
        </ul>
        <button type="button" aria-expanded={!closed.tools} onClick={() => setClosed({ ...closed, tools: !closed.tools })} className="mt-5 mb-1 flex w-full items-center justify-between rounded-lg py-0.5 pr-2 pl-2.5 text-xs font-semibold text-rail-ink-2 hover:text-rail-ink">Tools{closed.tools ? <ChevronRight className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}</button>
        {!closed.tools && <ul className="space-y-px">{TOOLS.map(({ to, label, icon: Icon }) => <li key={to}><Row href={href(to)} active={at(to)}><Icon className="size-4 shrink-0" aria-hidden />{label}</Row></li>)}</ul>}
        <div className="mt-5 mb-1 flex items-center justify-between pr-1 pl-2.5"><h2 className="text-xs font-semibold text-rail-ink-2">Spaces</h2><button type="button" aria-label="New space" title="New space" className={TINY} onClick={() => setDlg({ kind: "space" })}><Plus className="size-4" aria-hidden /></button></div>
        <ul className="space-y-px">{spaces.map(spaceRow)}</ul>
        {!spaces.length && <p className="px-2.5 py-1 text-[13px] text-rail-ink-2">Create a space to group your lists.</p>}
      </div>
      <div className="flex items-center gap-1 p-2">
        <Menu label="Account" wrapperClassName="flex-1" trigger={(p) => <button type="button" {...p} className="flex w-full min-w-0 items-center gap-2 rounded-lg p-1.5 text-left text-[13px] hover:bg-rail-hover"><Avatar person={person(uid)} size="md" /><span className="truncate">{person(uid).name}</span></button>}>
          <MenuItem icon={Settings} onSelect={() => router.push(`${href("settings")}?tab=me`)}>My profile</MenuItem>
          <MenuItem icon={LogOut} onSelect={() => { void signOut(); }}>Log out</MenuItem>
        </Menu>
        <button type="button" onClick={toggle} aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"} title={theme === "dark" ? "Light theme" : "Dark theme"} className={cn(TINY, "size-8")}>{theme === "dark" ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}</button>
      </div>

      {dlg?.kind === "space" && <NameDialog title="New space" initialColor={COLORS[spaces.length % COLORS.length]} submitLabel="Create space" onClose={() => setDlg(null)} onSubmit={async (n, c) => { const { listId } = await createSpace(wid, n, c); router.push(href(`l/${listId}`)); }} />}
      {dlg?.kind === "folder" && <NameDialog title="New folder" submitLabel="Create folder" onClose={() => setDlg(null)} onSubmit={(n) => createFolder(wid, dlg.spaceId, n)} />}
      {dlg?.kind === "list" && <NewListDialog spaceId={dlg.spaceId} folderId={dlg.folderId} onClose={() => setDlg(null)} onCreated={(id) => router.push(href(`l/${id}`))} />}
      {dlg?.kind === "template" && <SaveTemplateDialog kind="list" name={dlg.name} tasks={tasks.filter((t) => t.listId === dlg.id && !t.parentId)} onClose={() => setDlg(null)} />}
      {dlg?.kind === "rename" && <NameDialog title={`Rename ${dlg.what}`} initial={dlg.name} initialColor={dlg.color} submitLabel="Save" onClose={() => setDlg(null)} onSubmit={(name, color) => dlg.what === "space" ? updateSpace(wid, dlg.id, { name, color }) : dlg.what === "folder" ? updateFolder(wid, dlg.id, { name }) : updateList(wid, dlg.id, { name })} />}
      {dlg?.kind === "delete" && othersIn(dlg) > 0 && (
        <Dialog title={`You can’t delete ${dlg.name}`} onClose={() => setDlg(null)} footer={<Button data-autofocus onClick={() => setDlg(null)}>Close</Button>}><p className="text-sm text-ink-2">{othersTasks(othersIn(dlg))}</p></Dialog>
      )}
      {dlg?.kind === "delete" && !othersIn(dlg) && (
        <ConfirmDialog title={`Delete ${dlg.name}?`} confirmLabel={`Delete ${dlg.what}`} onClose={() => setDlg(null)} onConfirm={async () => {
          const here = dlg.what === "list" ? at(`l/${dlg.id}`) : dlg.what === "space" && (at(`s/${dlg.id}`) || lists.some((l) => l.spaceId === dlg.id && at(`l/${l.id}`)));
          await (dlg.what === "space" ? deleteSpace : dlg.what === "folder" ? deleteFolder : deleteList)(wid, dlg.id);
          if (here) router.push(href("today"));
        }}>
          {dlg.what === "folder" ? "The lists inside stay and move up into the space." : `This permanently deletes ${inside(dlg).length} tasks for everyone. It can’t be undone.`}
        </ConfirmDialog>
      )}
    </nav>
  );
}
