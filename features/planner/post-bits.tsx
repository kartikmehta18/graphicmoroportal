"use client";
import { useDraggable } from "@dnd-kit/core";
import { useClosePopover } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { dateTimeLabel, timeLabel } from "@/lib/dates";
import { setParam } from "@/lib/nav";
import type { Post } from "@/lib/types";
import { needsHand, platformLabel, postState, postTime, STATE, type PostState } from "./post-helpers";

export const openPost = (id: string) => setParam("post", id);

export function StateIcon({ state, className }: { state: PostState; className?: string }) {
  const { icon: Icon, color } = STATE[state];
  return <Icon className={cn("size-3.5 shrink-0", className)} style={{ color }} aria-hidden />;
}
export function StateLabel({ state }: { state: PostState }) {
  return <span className={cn("inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap", needsHand(state) && "font-semibold text-danger")}><StateIcon state={state} />{STATE[state].label}</span>;
}
/** Published posts are history, so they stay where they are. */
export function useDragPost(post: Post, fixed = false) {
  const d = useDraggable({ id: fixed ? `fixed:${post.id}` : post.id, disabled: fixed || post.status === "published" });
  return { ref: d.setNodeRef, dragging: d.isDragging, listeners: d.listeners };
}
export function describe(post: Post, now: number) {
  const at = postTime(post);
  return `${post.title}, ${STATE[postState(post, now)].label.toLowerCase()}${at ? `, ${dateTimeLabel(at)}` : ", no date"}`;
}

export function ChipBody({ post, now, roomy }: { post: Post; now: number; roomy?: boolean }) {
  const at = postTime(post);
  return (
    <>
      <StateIcon state={postState(post, now)} className="mt-[3px]" />
      <span className="min-w-0 flex-1">
        <span className={cn("block", roomy ? "line-clamp-2 break-words" : "truncate")}>{post.title}</span>
        {(at || roomy) && <span className="block truncate text-xs text-ink-3">{[at && timeLabel(at), roomy && post.platforms.map(platformLabel).join(", ")].filter(Boolean).join(" · ")}</span>}
      </span>
    </>
  );
}
const CHIP = "flex w-full items-start gap-1.5 rounded-md border bg-surface px-1.5 py-1 text-left text-[13px] leading-snug";
/** One post on the calendar. Click opens it, dragging moves it to another day. */
export function PostChip({ post, now, roomy, fixed }: { post: Post; now: number; roomy?: boolean; /** A second copy of a post that is already draggable elsewhere. */ fixed?: boolean }) {
  const { ref, dragging, listeners } = useDragPost(post, fixed);
  const closePopover = useClosePopover();
  const planned = post.status === "idea" || post.status === "draft";
  return (
    <button ref={ref} type="button" {...listeners} onClick={() => { closePopover(); openPost(post.id); }} aria-label={describe(post, now)} title={describe(post, now)}
      className={cn(CHIP, "hover:border-ink-3", planned ? "border-dashed border-line-strong" : needsHand(postState(post, now)) ? "border-danger" : "border-line", dragging && "opacity-40")}>
      <ChipBody post={post} now={now} roomy={roomy} />
    </button>
  );
}
export const DragGhost = ({ post, now }: { post: Post; now: number }) => <div className={cn(CHIP, "w-48 cursor-grabbing border-brand shadow-pop")}><ChipBody post={post} now={now} /></div>;
