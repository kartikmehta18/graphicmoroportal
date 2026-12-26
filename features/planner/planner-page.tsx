"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { addMonths, addWeeks, endOfWeek, format, isSameMonth, startOfWeek } from "date-fns";
import { CalendarClock, ChevronLeft, ChevronRight, FilterX, Plus } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, EmptyState, ErrorNote, IconButton, Select, Spinner, Tabs } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { PLATFORMS, POST_STATUSES } from "@/lib/constants";
import { col } from "@/lib/data/core";
import { updatePost } from "@/lib/data/posts";
import { dateTimeLabel, fromDay, toDay } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import { setParam } from "@/lib/nav";
import type { Day, Platform, Post, PostStatus } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { BoardView, ListView } from "./board-list";
import { MonthView, WeekView } from "./calendar";
import { PostEditor, type PostDefaults } from "./post-editor";
import { byTime, checkPost, needsHand, onDay, postState, useNow } from "./post-helpers";
import { DragGhost, openPost, PostChip, StateIcon } from "./post-bits";

type View = "month" | "week" | "board" | "list";
const VIEWS: { id: View; label: string }[] = [{ id: "month", label: "Month" }, { id: "week", label: "Week" }, { id: "board", label: "Board" }, { id: "list", label: "List" }];
const FILTER = "max-w-40 max-sm:min-w-0 max-sm:flex-1 max-sm:px-1.5!";
const NO_FILTER = { platform: "", owner: "", status: "" };

export function PlannerPage() {
  const { wid, uid, members } = useWorkspace();
  const params = useSearchParams();
  const now = useNow();
  const { data: all, loading, error } = useLiveQuery<Post>(`posts/${wid}/${uid}`, () => col(wid, "posts"));
  const [anchorDay, setAnchor] = useState<Day | null>(null);
  const [filter, setFilter] = useState(NO_FILTER);
  const [creating, setCreating] = useState<PostDefaults | null>(null);
  const [toSchedule, setToSchedule] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }));

  const view = VIEWS.find((v) => v.id === params.get("view"))?.id ?? "month";
  const postId = params.get("post");
  const open = postId ? all.find((p) => p.id === postId) : undefined;
  const anchor = anchorDay ?? toDay(now);
  const calendar = view === "month" || view === "week";
  const filtering = Object.values(filter).some(Boolean);
  const posts = all.filter((p) => (!filter.platform || p.platforms.includes(filter.platform as Platform)) && (!filter.owner || p.ownerId === filter.owner) && (!filter.status || p.status === filter.status));
  const waiting = all.filter((p) => needsHand(postState(p, now))).sort(byTime);
  const undated = posts.filter((p) => p.status !== "published" && !p.scheduledAt).sort(byTime);
  const dragged = all.find((p) => p.id === dragId);

  const step = (n: number) => setAnchor(toDay(view === "month" ? addMonths(fromDay(anchor), n) : addWeeks(fromDay(anchor), n)));
  const createOn = (d: Day) => {
    const at = onDay(d, null, now);
    setCreating(at > now ? { scheduledAt: at } : {});
  };
  const close = () => { setToSchedule(null); setParam("post", null); };

  const move = async (post: Post, day: Day) => {
    if (post.scheduledAt && toDay(post.scheduledAt) === day) return;
    const at = onDay(day, post.scheduledAt, now);
    if (at <= now) return toast(`${dateTimeLabel(at)} has passed. Drop it on a later day.`, { tone: "error" });
    const before = post.scheduledAt;
    const ok = await attempt(updatePost(wid, post.id, { scheduledAt: at }).then(() => true), "The post was not moved. Try again.");
    if (ok) toast(`Moved to ${dateTimeLabel(at)}`, { action: { label: "Undo", run: () => void attempt(updatePost(wid, post.id, { scheduledAt: before })) } });
  };
  const setStatus = async (post: Post, status: PostStatus) => {
    if (post.status === status) return;
    if (status === "published") {
      openPost(post.id);
      return toast("Check the post, then publish it with the button below it.");
    }
    if (status === "scheduled" && Object.keys(checkPost(post, "schedule", now)).length) {
      setToSchedule(post.id);
      return openPost(post.id);
    }
    await attempt(updatePost(wid, post.id, { status }), "The post was not moved. Try again.");
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragId(null);
    const post = all.find((p) => p.id === active.id);
    if (!post || !over) return;
    const [kind, value] = String(over.id).split(":");
    void (kind === "day" ? move(post, value) : setStatus(post, value as PostStatus));
  };
  const pick = (key: keyof typeof NO_FILTER) => (e: React.ChangeEvent<HTMLSelectElement>) => setFilter((f) => ({ ...f, [key]: e.target.value }));

  return (
    <>
      <PageHeader title="Post planner" actions={<Button variant="primary" icon={Plus} onClick={() => setCreating({})}>New post</Button>}>
        <Tabs label="View" value={view} onChange={(v) => setParam("view", v === "month" ? null : v, "replace")} items={VIEWS} />
        {calendar && (
          <div className="flex items-center">
            <IconButton icon={ChevronLeft} label={`Previous ${view}`} onClick={() => step(-1)} />
            <span aria-live="polite" className="min-w-28 text-center text-[13px] font-medium">{rangeLabel(view, anchor)}</span>
            <IconButton icon={ChevronRight} label={`Next ${view}`} onClick={() => step(1)} />
            <Button size="sm" variant="ghost" onClick={() => setAnchor(null)}>Today</Button>
          </div>
        )}
        <div className="flex items-center gap-2 max-sm:w-full sm:ml-auto">
          <Select aria-label="Platform" size="sm" className={FILTER} value={filter.platform} onChange={pick("platform")}><option value="">Any platform</option>{PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select>
          <Select aria-label="Owner" size="sm" className={FILTER} value={filter.owner} onChange={pick("owner")}><option value="">Any owner</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          <Select aria-label="Status" size="sm" className={FILTER} value={filter.status} onChange={pick("status")}><option value="">Any status</option>{POST_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select>
          {filtering && <IconButton icon={FilterX} label="Clear filters" onClick={() => setFilter(NO_FILTER)} />}
        </div>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? <Spinner /> : error ? <div className="p-6"><ErrorNote>Posts could not be loaded. Check your connection and reload the page.</ErrorNote></div> : (
          <div className="flex min-h-full flex-col gap-4 p-4 sm:p-6">
            {waiting.length > 0 && view !== "list" && <Waiting posts={waiting} now={now} />}
            {filtering && !posts.length && <p className="text-sm text-ink-2">No post matches these filters. <button type="button" className="font-semibold text-brand-ink underline underline-offset-2" onClick={() => setFilter(NO_FILTER)}>Clear them</button></p>}
            <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={(e) => setDragId(String(e.active.id))} onDragCancel={() => setDragId(null)} onDragEnd={onDragEnd}>
              {calendar && (
                <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_13rem]">
                  {view === "month" ? <MonthView posts={posts} anchor={anchor} now={now} onCreate={createOn} /> : <WeekView posts={posts} anchor={anchor} now={now} onCreate={createOn} />}
                  <section aria-label="Posts without a date">
                    <h2 className="text-[13px] font-semibold">No date yet</h2>
                    <p className="mb-2 text-xs text-ink-3">{undated.length ? "Drag one onto a day, or open it to set a date." : "Ideas and drafts without a date wait here."}</p>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 xl:grid-cols-1">{undated.map((p) => <PostChip key={p.id} post={p} now={now} roomy />)}</div>
                  </section>
                </div>
              )}
              {view === "board" && <div className="min-h-0 flex-1"><BoardView posts={posts} now={now} onCreate={(status) => setCreating({ status })} /></div>}
              {view === "list" && (all.length ? <ListView posts={posts} now={now} /> : <EmptyState icon={CalendarClock} title="No posts planned" action={<Button variant="primary" icon={Plus} onClick={() => setCreating({})}>New post</Button>}>Write a post, choose where it goes and give it a date. Team channel posts go out by themselves.</EmptyState>)}
              <DragOverlay dropAnimation={null}>{dragged && <DragGhost post={dragged} now={now} />}</DragOverlay>
            </DndContext>
          </div>
        )}
      </div>
      {creating && <PostEditor post={null} defaults={creating} now={now} onClose={() => setCreating(null)} />}
      {open && !creating && <PostEditor key={open.id} post={open} goal={toSchedule === open.id ? "schedule" : undefined} now={now} onClose={close} />}
      {postId && !open && !loading && !error && !creating && <Dialog title="Post not found" onClose={close} footer={<Button onClick={close}>Back to the planner</Button>}><p className="text-sm text-ink-2">Someone deleted this post, or the link is wrong.</p></Dialog>}
    </>
  );
}

function rangeLabel(view: View, anchor: Day) {
  const d = fromDay(anchor);
  if (view === "month") return format(d, "MMMM yyyy");
  const a = startOfWeek(d, { weekStartsOn: 1 });
  const b = endOfWeek(d, { weekStartsOn: 1 });
  return `${format(a, isSameMonth(a, b) ? "d" : "d MMM")} – ${format(b, "d MMM yyyy")}`;
}
function Waiting({ posts, now }: { posts: Post[]; now: number }) {
  return (
    <section aria-label="Waiting for someone" className="rounded-lg bg-sun-soft px-3 py-2.5 text-[13px] text-sun-ink">
      <h2 className="font-semibold">{posts.length === 1 ? "1 post is waiting for someone" : `${posts.length} posts are waiting for someone`}</h2>
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
        {posts.slice(0, 6).map((p) => (
          <li key={p.id} className="max-w-full"><button type="button" onClick={() => openPost(p.id)} className="flex max-w-full items-center gap-1.5 underline-offset-2 hover:underline"><StateIcon state={postState(p, now)} /><span className="truncate">{p.title}</span><span className="shrink-0">{postState(p, now) === "stuck" ? "not published" : "ready to post"}</span></button></li>
        ))}
        {posts.length > 6 && <li><button type="button" className="underline underline-offset-2" onClick={() => setParam("view", "list")}>See all</button></li>}
      </ul>
    </section>
  );
}
