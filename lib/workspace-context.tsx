"use client";
import { createContext, use, useMemo, type ReactNode } from "react";
import { limit, orderBy, query, where } from "firebase/firestore";
import { useAuth } from "./auth-context";
import { col, ref, wsRef } from "./data/core";
import { useLiveDoc, useLiveQuery } from "./live";
import type { Channel, Folder, Member, Notification, Role, Space, Status, Task, TaskList, TimeEntry, Workspace } from "./types";

export interface WorkspaceState {
  wid: string;
  uid: string;
  workspace: Workspace;
  role: Role;
  isAdmin: boolean;
  /** Whoever made something, and admins. The same as in firestore.rules. */
  mayDelete: (x: { createdBy: string }) => boolean;
  /** Also a subtask of a task you made. */
  mayDeleteTask: (t: Pick<Task, "createdBy" | "parentId">) => boolean;
  members: Member[];
  /** Never undefined: people who left come back as "Former teammate". */
  person: (id: string) => Member;
  spaces: Space[];
  folders: Folder[];
  lists: TaskList[];
  /** Every task in the workspace, subtasks included, in manual order. */
  tasks: Task[];
  tasksLoading: boolean;
  channels: Channel[];
  notifications: Notification[];
  /** channel id -> when I last read it (ms) */
  reads: Record<string, number>;
  isUnread: (c: Channel) => boolean;
  runningTimer: TimeEntry | null;
  statusesOf: (spaceId: string) => Status[];
  statusOf: (t: Pick<Task, "spaceId" | "statusId">) => Status;
  isDone: (t: Pick<Task, "spaceId" | "statusId">) => boolean;
}
const Ctx = createContext<WorkspaceState | null>(null);
export function useWorkspace(): WorkspaceState {
  const v = use(Ctx);
  if (!v) throw new Error("useWorkspace must be used inside a workspace page.");
  return v;
}
const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
const FALLBACK: Status = { id: "", name: "No status", color: "#7A8781", kind: "open" };

export function WorkspaceProvider({ wid, children, loading, missing }: { wid: string; children: ReactNode; loading: ReactNode; missing: ReactNode }) {
  const { user } = useAuth();
  const uid = user?.uid ?? "";
  const ws = useLiveDoc<Workspace>(uid ? `ws/${wid}/${uid}` : null, () => wsRef(wid));
  const ok = !!ws.data?.memberIds.includes(uid);
  const k = (name: string) => (ok ? `${name}/${wid}/${uid}` : null);

  const members = useLiveQuery<Member>(k("members"), () => col(wid, "members"));
  const spaces = useLiveQuery<Space>(k("spaces"), () => col(wid, "spaces"));
  const folders = useLiveQuery<Folder>(k("folders"), () => col(wid, "folders"));
  const lists = useLiveQuery<TaskList>(k("lists"), () => col(wid, "lists"));
  const tasks = useLiveQuery<Task>(k("tasks"), () => col(wid, "tasks"));
  // Two queries because the rules only allow asking for public channels or the ones you belong to.
  const open = useLiveQuery<Channel>(k("channels-public"), () => query(col(wid, "channels"), where("private", "==", false)));
  const mine = useLiveQuery<Channel>(k("channels-mine"), () => query(col(wid, "channels"), where("memberIds", "array-contains", uid)));
  const notifications = useLiveQuery<Notification>(k("notifications"), () => query(col(wid, "notifications"), where("recipientId", "==", uid)));
  const reads = useLiveDoc<{ channels?: Record<string, number> }>(k("reads"), () => ref(wid, "reads", uid));
  const timers = useLiveQuery<TimeEntry>(k("timer"), () => query(col(wid, "timeEntries"), where("userId", "==", uid), where("endedAt", "==", null)));

  const value = useMemo<WorkspaceState | null>(() => {
    if (!ws.data || !ok) return null;
    const people = new Map(members.data.map((m) => [m.id, m]));
    const taskMap = new Map(tasks.data.map((t) => [t.id, t]));
    const spaceMap = new Map(spaces.data.map((s) => [s.id, s]));
    const role = ws.data.roles[uid] ?? "member";
    const mayDelete = (x: { createdBy: string }) => role !== "member" || x.createdBy === uid;
    const readMap = reads.data?.channels ?? {};
    const statusesOf = (id: string) => spaceMap.get(id)?.statuses ?? [];
    const statusOf = (t: Pick<Task, "spaceId" | "statusId">) => {
      const all = statusesOf(t.spaceId);
      return all.find((s) => s.id === t.statusId) ?? all[0] ?? FALLBACK;
    };
    return {
      wid, uid, workspace: ws.data, role, isAdmin: role !== "member", mayDelete,
      mayDeleteTask: (t) => mayDelete(t) || (!!t.parentId && taskMap.get(t.parentId)?.createdBy === uid),
      members: [...members.data].sort((a, b) => a.name.localeCompare(b.name)),
      person: (id) => people.get(id) ?? { id, name: "Former teammate", email: "", photoURL: null, title: "", joinedAt: 0 },
      spaces: [...spaces.data].sort(byOrder), folders: [...folders.data].sort(byOrder), lists: [...lists.data].sort(byOrder),
      tasks: [...tasks.data].sort(byOrder), tasksLoading: tasks.loading || spaces.loading,
      channels: [...new Map([...open.data, ...mine.data].map((c) => [c.id, c])).values()].sort((a, b) => a.name.localeCompare(b.name)),
      notifications: [...notifications.data].sort((a, b) => b.createdAt - a.createdAt),
      reads: readMap,
      isUnread: (c) => !!c.lastMessageAt && c.lastMessageBy !== uid && c.memberIds.includes(uid) && c.lastMessageAt > (readMap[c.id] ?? 0),
      runningTimer: timers.data[0] ?? null,
      statusesOf, statusOf, isDone: (t) => statusOf(t).kind === "done",
    };
  }, [wid, uid, ok, ws.data, members.data, spaces.data, spaces.loading, folders.data, lists.data, tasks.data, tasks.loading, open.data, mine.data, notifications.data, reads.data, timers.data]);

  if (user === undefined || ws.loading) return loading;
  if (!value) return missing;
  return <Ctx value={value}>{children}</Ctx>;
}

export const recent = (wid: string, name: "updates" | "timeEntries", from: string) => query(col(wid, name), where("day", ">=", from), orderBy("day", "desc"), limit(500));
