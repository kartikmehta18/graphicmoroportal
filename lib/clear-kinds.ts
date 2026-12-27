/** What Settings > Danger zone can clear by date. Shared by the page and the server. */
export const CLEAR_KINDS = [
  { id: "finished", label: "Finished tasks", one: "finished task", many: "finished tasks", note: "By the day they were finished. Their subtasks, comments and history go too." },
  { id: "unfinished", label: "Unfinished tasks", one: "unfinished task", many: "unfinished tasks", note: "By the day they were created, also when someone is still working on them." },
  { id: "messages", label: "Chat messages", one: "chat message", many: "chat messages", note: "In every channel, private ones and direct messages included. Replies go with their message." },
  { id: "updates", label: "Daily updates", one: "daily update", many: "daily updates", note: "By the day they are for." },
  { id: "published", label: "Published posts", one: "published post", many: "published posts", note: "By the day they were published. Only the planner copy: posts on Instagram and other sites stay." },
  { id: "unpublished", label: "Unpublished posts", one: "unpublished post", many: "unpublished posts", note: "Ideas, drafts and posts that never went out, by their planned day. Without one, by the day they were created." },
  { id: "time", label: "Time entries", one: "time entry", many: "time entries", note: "By the day they are for. Running timers stay." },
  { id: "notifications", label: "Inbox notifications", one: "notification", many: "notifications", note: "For everyone, read or not." },
] as const;
export type ClearKind = (typeof CLEAR_KINDS)[number]["id"];
export type ClearCounts = Partial<Record<ClearKind, number>>;
