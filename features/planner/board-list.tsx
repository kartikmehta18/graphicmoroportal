"use client";
import { useDroppable } from "@dnd-kit/core";
import { Plus } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/controls";
import { plainText } from "@/components/ui/markdown";
import { cn } from "@/lib/cn";
import { POST_STATUSES } from "@/lib/constants";
import { dateTimeLabel } from "@/lib/dates";
import type { Post, PostStatus } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { byTime, needsHand, platformLabel, postState, postTime } from "./post-helpers";
import { describe, openPost, StateIcon, StateLabel, useDragPost } from "./post-bits";

const newestFirst = (a: Post, b: Post) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0);

export function BoardView({ posts, now, onCreate }: { posts: Post[]; now: number; onCreate: (s: PostStatus) => void }) {
  return (
    <div className="grid h-full min-h-80 auto-cols-[78vw] grid-flow-col gap-3 overflow-x-auto pb-2 sm:auto-cols-[minmax(15rem,1fr)]">
      {POST_STATUSES.map((s) => <Column key={s.id} status={s} now={now} onCreate={onCreate} posts={posts.filter((p) => p.status === s.id).sort(s.id === "published" ? newestFirst : byTime)} />)}
    </div>
  );
}
function Column({ status, posts, now, onCreate }: { status: (typeof POST_STATUSES)[number]; posts: Post[]; now: number; onCreate: (s: PostStatus) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `status:${status.id}` });
  return (
    <section ref={setNodeRef} aria-label={status.label} className={cn("flex min-h-0 flex-col rounded-xl bg-sunken p-2", isOver && "ring-2 ring-brand ring-inset")}>
      <div className="flex h-8 items-center gap-2 px-1.5">
        <StateIcon state={status.id} /><h2 className="text-[13px] font-semibold">{status.label}</h2><span className="text-xs text-ink-3">{posts.length}</span>
        {status.id !== "published" && <IconButton icon={Plus} label={`New post in ${status.label.toLowerCase()}`} className="ml-auto size-7" onClick={() => onCreate(status.id)} />}
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pt-1">{posts.map((p) => <BoardCard key={p.id} post={p} now={now} />)}</div>
    </section>
  );
}
function BoardCard({ post, now }: { post: Post; now: number }) {
  const { person } = useWorkspace();
  const { ref, dragging, listeners } = useDragPost(post);
  const at = postTime(post);
  const state = postState(post, now);
  return (
    <button ref={ref} type="button" {...listeners} onClick={() => openPost(post.id)} aria-label={describe(post, now)} className={cn("block w-full rounded-lg border border-line bg-surface p-3 text-left hover:border-line-strong", dragging && "opacity-40")}>
      <span className="line-clamp-2 font-medium break-words">{post.title}</span>
      {post.body && <span className="mt-1 line-clamp-2 text-[13px] break-words text-ink-3">{plainText(post.body)}</span>}
      <span className="mt-2 flex items-end gap-2 text-xs text-ink-3">
        <span className="min-w-0 flex-1">
          {state !== post.status && <StateLabel state={state} />}
          <span className="block truncate">{at ? dateTimeLabel(at) : "No date"}</span>
          {post.platforms.length > 0 && <span className="block truncate">{post.platforms.map(platformLabel).join(", ")}</span>}
        </span>
        <Avatar person={person(post.ownerId)} />
      </span>
    </button>
  );
}

export function ListView({ posts, now }: { posts: Post[]; now: number }) {
  const is = (p: Post) => postState(p, now);
  const open = posts.filter((p) => p.status !== "published" && !needsHand(is(p)));
  const groups = [
    { name: "Waiting for someone", posts: posts.filter((p) => needsHand(is(p))).sort(byTime) },
    { name: "Coming up", posts: open.filter((p) => p.scheduledAt).sort(byTime) },
    { name: "No date yet", posts: open.filter((p) => !p.scheduledAt).sort(byTime) },
    { name: "Published", posts: posts.filter((p) => p.status === "published").sort(newestFirst) },
  ].filter((g) => g.posts.length);
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.name}>
          <h2 className="mb-1.5 flex items-baseline gap-2 text-sm font-semibold">{g.name}<span className="text-xs font-normal text-ink-3">{g.posts.length}</span></h2>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">{g.posts.map((p) => <Row key={p.id} post={p} now={now} />)}</ul>
        </section>
      ))}
    </div>
  );
}
function Row({ post, now }: { post: Post; now: number }) {
  const { person } = useWorkspace();
  const at = postTime(post);
  return (
    <li>
      <button type="button" onClick={() => openPost(post.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-3 py-2 text-left hover:bg-sunken focus-visible:-outline-offset-2 md:grid-cols-[minmax(0,1fr)_13rem_8rem_9.5rem_auto]">
        <span className="truncate font-medium">{post.title}</span>
        <span className="hidden truncate text-[13px] text-ink-3 md:block">{post.platforms.map(platformLabel).join(", ") || "No platform yet"}</span>
        <StateLabel state={postState(post, now)} />
        <span className="text-[13px] text-ink-2">{at ? dateTimeLabel(at) : "No date"}</span>
        <Avatar person={person(post.ownerId)} className="justify-self-end" />
      </button>
    </li>
  );
}
