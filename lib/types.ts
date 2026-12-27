/**
 * Shared data model. Conventions:
 * - Calendar days are "yyyy-MM-dd" strings, so a due date never shifts between timezones.
 * - Moments are epoch milliseconds. createdAt/updatedAt are written with serverTimestamp()
 *   and converted to milliseconds when read (see lib/live.ts).
 */
export type Role = "owner" | "admin" | "member";
export type Day = string;

export interface UserPrefs {
  emailAssigned: boolean;
  emailMentions: boolean;
  emailDigest: boolean;
  /** The team's reminder to post a daily update. */
  emailReminder: boolean;
  /** Browser notifications. Profiles made before they existed lack these, so read prefs with readPrefs() from lib/push/rules.ts. */
  pushAssigned: boolean;
  pushMentions: boolean;
  pushComments: boolean;
  pushUpdates: boolean;
  pushPosts: boolean;
  pushDue: boolean;
  pushReminder: boolean;
  /** "direct" = direct messages, replies to me and mentions. */
  pushChat: "all" | "direct" | "off";
  quiet: QuietHours | null;
}
/** Times are "HH:mm" on this person's own clock. */
export interface QuietHours { from: string; to: string; timezone: string }
export const DEFAULT_PREFS: UserPrefs = {
  emailAssigned: true, emailMentions: true, emailDigest: true, emailReminder: true,
  pushAssigned: true, pushMentions: true, pushComments: true, pushUpdates: true, pushPosts: true, pushDue: true, pushReminder: true, pushChat: "all", quiet: null,
};
/** A browser that receives notifications, at users/{uid}/devices/{id}. */
export interface Device { id: string; token: string; label: string; createdAt: number; lastSeenAt: number }

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  photoURL: string | null;
  prefs: UserPrefs;
  lastWorkspaceId: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  color: string;
  ownerId: string;
  memberIds: string[];
  roles: Record<string, Role>;
  timezone: string;
  /** Hour (0-23, workspace timezone) when the daily digest email goes out. */
  digestHour: number;
  digestEnabled: boolean;
  /** Missing until an admin sets it. Only the server writes these three. */
  updateReminder?: UpdateReminder;
  /** The latest reminder that went out, and how many people it was for. */
  lastUpdateReminder?: string;
  lastUpdateReminderCount?: number;
  createdAt: number;
}
/** When everyone who has not posted a daily update is reminded, on the workspace's own clock. */
export interface UpdateReminder {
  enabled: boolean;
  time: string; // "HH:mm"
  days: number[]; // 0 is Sunday, as in Date.getDay()
}

export interface Member {
  id: string;
  name: string;
  email: string;
  photoURL: string | null;
  title: string;
  joinedAt: number;
}

export interface Invite {
  id: string; // lower-case email
  email: string;
  role: Exclude<Role, "owner">;
  workspaceId: string;
  workspaceName: string;
  invitedBy: string;
  invitedByName: string;
  createdAt: number;
}

export type StatusKind = "open" | "active" | "done";
export interface Status {
  id: string;
  name: string;
  color: string;
  kind: StatusKind;
}

export interface Space {
  id: string;
  name: string;
  color: string;
  statuses: Status[];
  order: number;
  createdBy: string;
  createdAt: number;
}
export interface Folder {
  id: string;
  spaceId: string;
  name: string;
  order: number;
  createdBy: string;
}
export interface TaskList {
  id: string;
  spaceId: string;
  folderId: string | null;
  name: string;
  description: string;
  order: number;
  createdBy: string;
}

export type Priority = "urgent" | "high" | "normal" | "low";
export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}
export interface TaskLink {
  id: string;
  title: string;
  url: string;
}
export interface Task {
  id: string;
  listId: string;
  spaceId: string;
  /** Set on subtasks. */
  parentId: string | null;
  title: string;
  description: string;
  statusId: string;
  priority: Priority | null;
  assigneeIds: string[];
  tags: string[];
  startDate: Day | null;
  dueDate: Day | null;
  estimateMinutes: number | null;
  checklist: ChecklistItem[];
  links: TaskLink[];
  /** Ids of tasks that must finish first. */
  blockedBy: string[];
  /** Custom field id -> value. Missing on tasks made before custom fields existed. */
  custom?: Record<string, FieldValue>;
  recurrence?: Recurrence | null;
  /** On the next round of a repeating task: the task whose finishing added it. */
  repeatOf?: string;
  order: number;
  commentCount: number;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}
export interface Comment {
  id: string;
  authorId: string;
  text: string;
  mentions: string[];
  createdAt: number;
  editedAt: number | null;
}
export interface Activity {
  id: string;
  actorId: string;
  text: string;
  createdAt: number;
}

export interface Channel {
  id: string;
  type: "channel" | "dm";
  name: string;
  topic: string;
  private: boolean;
  memberIds: string[];
  createdBy: string;
  createdAt: number;
  lastMessageAt: number | null;
  lastMessageBy: string | null;
}
export interface Message {
  id: string;
  authorId: string;
  text: string;
  mentions: string[];
  /** emoji -> user ids */
  reactions: Record<string, string[]>;
  replyCount: number;
  lastReplyAt: number | null;
  /** Set when a scheduled post was published into the channel. */
  postId: string | null;
  createdAt: number;
  editedAt: number | null;
}

export type Mood = "great" | "good" | "okay" | "rough";
export interface DailyUpdate {
  id: string; // `${day}_${uid}`
  day: Day;
  authorId: string;
  done: string;
  today: string;
  blockers: string;
  mood: Mood | null;
  taskIds: string[];
  reactions: Record<string, string[]>;
  createdAt: number;
  updatedAt: number;
}

export type PostStatus = "idea" | "draft" | "scheduled" | "published";
export type Platform = "team" | "instagram" | "facebook" | "linkedin" | "x" | "youtube" | "tiktok" | "blog" | "newsletter";
export interface Post {
  id: string;
  title: string;
  body: string;
  platforms: Platform[];
  status: PostStatus;
  /** Epoch ms. Required while status is "scheduled". */
  scheduledAt: number | null;
  publishedAt: number | null;
  /**
   * When the owner was told an outside-platform post is due. The app cannot post to Instagram etc. itself:
   * only posts whose platforms are just ["team"] publish on their own (see lib/server/jobs.ts).
   */
  remindedAt: number | null;
  /** Channel that receives the post when it goes live. */
  channelId: string | null;
  ownerId: string;
  mediaUrl: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface Doc {
  id: string;
  title: string;
  content: string; // Markdown
  parentId: string | null;
  spaceId: string | null;
  order: number;
  createdBy: string;
  updatedBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface TimeEntry {
  id: string;
  userId: string;
  taskId: string | null;
  note: string;
  day: Day;
  startedAt: number;
  /** null while the timer is running. */
  endedAt: number | null;
  minutes: number;
}

export type NotificationKind = "assigned" | "comment" | "mention" | "chat" | "due" | "post" | "update" | "reminder";
export interface Notification {
  id: string;
  recipientId: string;
  actorId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  /** Path inside the workspace, e.g. "l/abc?task=xyz". */
  href: string;
  read: boolean;
  createdAt: number;
}

/* ---------- Custom fields, recurring tasks, templates ---------- */
export type FieldType = "text" | "number" | "money" | "select" | "multi" | "date" | "checkbox" | "url" | "person";
/** text/url: string, number/money: number, select: option id, multi/person: ids, date: Day, checkbox: boolean */
export type FieldValue = string | number | boolean | string[] | null;
export interface FieldOption {
  id: string;
  label: string;
  color: string;
}
export interface CustomField {
  id: string;
  name: string;
  type: FieldType;
  options: FieldOption[];
  /** ISO code, used by "money". */
  currency: string;
  /** null = available in every space. */
  spaceId: string | null;
  order: number;
  createdBy: string;
  createdAt: number;
}
export interface Recurrence {
  every: number;
  unit: "day" | "week" | "month";
  /** 0 (Sunday) to 6. Only for unit "week"; empty = same weekday as the due date. */
  weekdays: number[];
  /** "schedule" counts from the due date, "completion" from the day it was finished. */
  from: "schedule" | "completion";
  until: Day | null;
  /** Only for unit "month": the day it was set up on, so the 31st comes back after a shorter month. */
  monthDay?: number;
}
export interface TemplateTask {
  title: string;
  description: string;
  priority: Priority | null;
  tags: string[];
  estimateMinutes: number | null;
  checklist: string[];
  /** Days after the day the template is used. */
  dueInDays: number | null;
  subtasks: { title: string; dueInDays: number | null }[];
}
export interface Template {
  id: string;
  name: string;
  description: string;
  kind: "task" | "list";
  tasks: TemplateTask[];
  createdBy: string;
  createdAt: number;
}

/* ---------- Automations ---------- */
export type AutomationTrigger =
  | { type: "created" }
  | { type: "status"; to: string | null; toKind: StatusKind | null }
  | { type: "assigned" }
  | { type: "priority"; to: Priority | null }
  /** Runs from the scheduled job. Negative = days before the due date. */
  | { type: "due"; offsetDays: number };
export type AutomationAction =
  | { type: "setStatus"; statusId: string }
  | { type: "setPriority"; priority: Priority | null }
  | { type: "assign" | "unassign"; userId: string }
  | { type: "addTag" | "removeTag"; tag: string }
  | { type: "setDue"; inDays: number }
  | { type: "moveToList"; listId: string }
  | { type: "comment"; text: string }
  | { type: "notify"; target: "creator" | "assignees" | "user"; userId: string | null; text: string }
  | { type: "postToChannel"; channelId: string; text: string };
export interface AutomationCondition {
  field: "priority" | "tag" | "assignee" | "list";
  op: "is" | "isNot";
  value: string;
}
export interface Automation {
  id: string;
  name: string;
  enabled: boolean;
  spaceId: string;
  /** null = every list in the space. */
  listId: string | null;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  createdBy: string;
  createdAt: number;
}

/* ---------- Forms ---------- */
export interface FormQuestion {
  id: string;
  label: string;
  help: string;
  type: "short" | "long" | "email" | "number" | "date" | "select" | "multi" | "checkbox";
  required: boolean;
  options: string[];
  /** Where the answer goes. "body" adds it to the description. */
  mapTo: "title" | "body" | "dueDate" | "priority";
}
export interface Form {
  id: string;
  title: string;
  description: string;
  thanks: string;
  listId: string;
  spaceId: string;
  questions: FormQuestion[];
  assigneeIds: string[];
  /** Only open forms can be read or answered from the public link. */
  open: boolean;
  createdBy: string;
  createdAt: number;
}

/* ---------- Goals ---------- */
export interface GoalTarget {
  id: string;
  name: string;
  /** "tasks" is worked out from finished tasks in listIds. */
  kind: "number" | "money" | "yesno" | "tasks";
  start: number;
  current: number;
  target: number;
  unit: string;
  listIds: string[];
}
export interface Goal {
  id: string;
  name: string;
  description: string;
  ownerIds: string[];
  startDate: Day | null;
  dueDate: Day | null;
  color: string;
  targets: GoalTarget[];
  archived: boolean;
  createdBy: string;
  createdAt: number;
}

/* ---------- Dashboards ---------- */
export type WidgetType = "number" | "tasks" | "status" | "workload" | "completed" | "goals" | "updates" | "posts" | "time" | "note";
export interface Widget {
  id: string;
  type: WidgetType;
  title: string;
  /** Columns out of 12, and height in rows. */
  w: number;
  h: number;
  config: Record<string, string | number | boolean | string[] | null>;
}
export interface Dashboard {
  id: string;
  name: string;
  /** In display order. */
  widgets: Widget[];
  createdBy: string;
  createdAt: number;
}

/* ---------- Whiteboards ---------- */
export interface Whiteboard {
  id: string;
  name: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}
export interface BoardItem {
  id: string;
  type: "note" | "text" | "rect" | "ellipse" | "diamond" | "arrow" | "pen" | "task";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  text: string;
  /** pen: flat x,y pairs relative to x/y. arrow: [x1,y1,x2,y2]. */
  points: number[];
  /** arrow: ids of the items it connects, if any. */
  fromId: string | null;
  toId: string | null;
  taskId: string | null;
  z: number;
  createdBy: string;
}
