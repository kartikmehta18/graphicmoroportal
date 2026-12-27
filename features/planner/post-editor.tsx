"use client";
import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Copy, CopyPlus, ExternalLink, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button, Field, IconButton, Input, Select, Tabs, Textarea } from "@/components/ui/controls";
import { Markdown } from "@/components/ui/markdown";
import { ConfirmDialog, Dialog } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { PLATFORMS } from "@/lib/constants";
import { notify } from "@/lib/data/notifications";
import { createPost, deletePost, postMessageText, publishPostNow, updatePost, type PostInput } from "@/lib/data/posts";
import { dateTimeLabel, toDay } from "@/lib/dates";
import { setParam, useHref } from "@/lib/nav";
import type { Platform, Post, PostStatus } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { checkPost, joinNames, lengths, outside, platformLabel, postState, timezoneLabel, type PostErrors } from "./post-helpers";

export type PostDefaults = Partial<Pick<PostInput, "status" | "scheduledAt">>;
type Goal = "save" | "schedule" | "publish";
const toInput = (p: PostInput): PostInput => ({ title: p.title, body: p.body, platforms: p.platforms, status: p.status, scheduledAt: p.scheduledAt, channelId: p.channelId, ownerId: p.ownerId, mediaUrl: p.mediaUrl });
const changes = (from: PostInput, to: PostInput) =>
  Object.fromEntries(Object.entries(to).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(from[k as keyof PostInput]))) as Partial<PostInput>;

/** Create (`post` is null) or edit a post. `goal` shows what is still missing, for a card dropped on Scheduled. */
export function PostEditor({ post, defaults, goal, now, onClose }: { post: Post | null; defaults?: PostDefaults; goal?: Goal; now: number; onClose: () => void }) {
  const { wid, uid, members, person, channels, mayDelete } = useWorkspace();
  const [base] = useState<PostInput>(() => toInput(post ?? { title: "", body: "", platforms: [], status: "draft", scheduledAt: null, channelId: null, ownerId: uid, mediaUrl: "", ...defaults }));
  const [fields, setFields] = useState<PostInput>(() => (goal === "schedule" ? { ...base, status: "scheduled" } : base));
  const [date, setDate] = useState(base.scheduledAt ? toDay(base.scheduledAt) : "");
  const [time, setTime] = useState(base.scheduledAt ? format(base.scheduledAt, "HH:mm") : "09:00");
  const [tried, setTried] = useState<Goal | null>(goal ?? null);
  const [busy, setBusy] = useState<"save" | "publish" | "copy" | null>(null);
  const [asking, setAsking] = useState<"discard" | "delete" | null>(null);

  const typed = date && time ? new Date(`${date}T${time}`).getTime() : NaN;
  const untouched = base.scheduledAt !== null && date === toDay(base.scheduledAt) && time === format(base.scheduledAt, "HH:mm");
  const v: PostInput = { ...fields, title: fields.title, scheduledAt: untouched ? base.scheduledAt : Number.isNaN(typed) ? null : typed };
  const set = (patch: Partial<PostInput>) => setFields((f) => ({ ...f, ...patch }));
  const patch = changes(base, v);
  const dirty = Object.keys(patch).length > 0;
  const live = post ? postState(post, now) : null;
  const published = live === "published";
  // Fixing the words of a post whose time has come must not force a new time.
  const keepsTime = base.status === "scheduled" && untouched;
  const errorsFor = (g: Goal): PostErrors => {
    const e = checkPost(v, g, now);
    if (keepsTime) delete e.scheduledAt;
    return e;
  };
  const errors = tried ? errorsFor(tried) : {};
  const passes = (g: Goal) => { setTried(g); return !Object.keys(errorsFor(g)).length; };

  const seen = channels.filter((c) => c.type === "channel");
  const channel = seen.find((c) => c.id === v.channelId);
  const hiddenChannel = !!v.channelId && !channel;
  const others = outside(v.platforms);
  const owner = v.ownerId === uid ? "you" : person(v.ownerId).name;

  const close = () => (dirty && !published ? setAsking("discard") : onClose());
  const store = async () => {
    const input = { ...v, title: v.title.trim() };
    const id = post ? (await updatePost(wid, post.id, patch), post.id) : await createPost(wid, input);
    if (v.ownerId !== base.ownerId || (!post && v.ownerId !== uid)) {
      void notify(wid, { recipientIds: [v.ownerId], kind: "post", title: `${person(uid).name} gave you a post: ${input.title}`, body: v.scheduledAt ? `Planned for ${dateTimeLabel(v.scheduledAt)}` : "", href: `planner?post=${id}` });
    }
    return id;
  };
  const save = async () => {
    if (busy || !passes(v.status === "scheduled" ? "schedule" : "save")) return;
    if (post && !dirty) return onClose();
    setBusy("save");
    const id = await attempt(store(), "The post was not saved. Check your connection and try again.");
    setBusy(null);
    if (!id) return;
    toast(v.status === "scheduled" && v.scheduledAt ? `Scheduled for ${dateTimeLabel(v.scheduledAt)}` : "Post saved");
    onClose();
  };
  const publish = async () => {
    if (!post || busy || !passes("publish")) return;
    setBusy("publish");
    const ok = await attempt((dirty ? store() : Promise.resolve(post.id)).then(() => publishPostNow(wid, { ...post, ...v })).then(() => true), "The post was not published. Check your connection and try again.");
    setBusy(null);
    if (!ok) return;
    toast(channel ? `Published in #${channel.name}` : "Marked as published");
    onClose();
  };
  const duplicate = async () => {
    if (!post) return;
    setBusy("copy");
    const id = await attempt(createPost(wid, { ...toInput(post), title: `${post.title.slice(0, 190)} (copy)`, status: "draft", scheduledAt: null, ownerId: uid }));
    setBusy(null);
    if (!id) return;
    toast("Copied to a new draft, without a date");
    setParam("post", id, "replace");
  };
  const copyText = () => navigator.clipboard.writeText(v.body.trim() || v.title.trim()).then(
    () => toast("Text copied"), () => toast("The browser blocked copying. Select the text and copy it by hand.", { tone: "error" }));

  const publishButton = post && !published && (
    <Button variant={live === "ready" ? "primary" : "secondary"} busy={busy === "publish"} disabled={hiddenChannel} title={hiddenChannel ? "Only someone in that channel can publish this" : undefined} onClick={publish}>
      {v.platforms.length > 0 && !others.length ? `Publish${channel ? ` to #${channel.name}` : ""} now` : "Mark as published"}
    </Button>
  );
  return (
    <>
      <Dialog title={published ? "Published post" : post ? "Edit post" : "New post"} width="max-w-4xl" onClose={close} footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {post && <>
            {mayDelete(post) && <IconButton icon={Trash2} label="Delete post" onClick={() => setAsking("delete")} />}
            <Button variant="ghost" icon={CopyPlus} busy={busy === "copy"} disabled={dirty && !published} title={dirty ? "Save your changes first" : undefined} onClick={duplicate}>Duplicate</Button>
          </>}
          <Button variant="ghost" icon={Copy} disabled={!v.body.trim() && !v.title.trim()} onClick={copyText}>Copy text</Button>
          <div className="ml-auto flex flex-wrap justify-end gap-2">
            {live !== "ready" && publishButton}
            {published ? <Button onClick={onClose}>Close</Button> : <Button variant={live === "ready" ? "secondary" : "primary"} busy={busy === "save"} onClick={save}>{v.status === "scheduled" && (base.status !== "scheduled" || !untouched) ? "Schedule post" : "Save post"}</Button>}
          </div>
        </div>
      }>
        {post && <Notice post={post} state={live!} action={publishButton} />}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_18rem]">
          <fieldset disabled={published} className="min-w-0 space-y-4">
            <Field label="Title" error={errors.title} hint="Names the post here and heads the channel message. It is not part of the copied text.">
              {(p) => <Input {...p} data-autofocus maxLength={200} value={v.title} onChange={(e) => set({ title: e.target.value })} />}
            </Field>
            <PlatformChoice value={v.platforms} error={errors.platforms} onChange={(platforms) => set({ platforms })} />
            <div>
              <Field label="Text">{(p) => <Textarea {...p} rows={6} value={v.body} onChange={(e) => set({ body: e.target.value })} placeholder="What the post says" />}</Field>
              <Counts input={v} />
            </div>
            <Field label="Link to an image or video (optional)" error={errors.mediaUrl}>{(p) => <Input {...p} type="url" inputMode="url" placeholder="https://" value={v.mediaUrl} onChange={(e) => set({ mediaUrl: e.target.value.trim() })} />}</Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Owner">
                {(p) => <Select {...p} value={v.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>
                  {!members.some((m) => m.id === v.ownerId) && <option value={v.ownerId}>{person(v.ownerId).name}</option>}
                  {members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === uid && " (you)"}</option>)}
                </Select>}
              </Field>
              <Field label={v.platforms.includes("team") ? "Channel" : "Channel (optional)"} error={errors.channelId} hint={!seen.length ? "There is no channel yet. Create one in Chat first." : undefined}>
                {(p) => <Select {...p} value={v.channelId ?? ""} onChange={(e) => set({ channelId: e.target.value || null })}>
                  <option value="">{v.platforms.includes("team") ? "Choose a channel" : "None"}</option>
                  {hiddenChannel && <option value={v.channelId!}>A channel you can’t open</option>}
                  {seen.map((c) => <option key={c.id} value={c.id}>#{c.name}{c.private && " (private)"}</option>)}
                </Select>}
              </Field>
            </div>
            {!published && (
              <div className="space-y-3 border-t border-line pt-4">
                <div className="flex"><Tabs<PostStatus> label="Status" value={v.status} onChange={(status) => set({ status })} items={[{ id: "idea", label: "Idea" }, { id: "draft", label: "Draft" }, { id: "scheduled", label: "Scheduled" }]} /></div>
                <div className="grid grid-cols-2 gap-4">
                  <Field label={v.status === "scheduled" ? "Date" : "Planned date (optional)"} error={errors.scheduledAt}>{(p) => <Input {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
                  <Field label="Time" hint={`Your time: ${timezoneLabel(v.scheduledAt ?? now)}`}>{(p) => <Input {...p} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
                </div>
                <p className="border-l-[3px] border-sun pl-3 text-[13px] text-ink-2">{whatHappens(v, channel?.name, others, owner)}</p>
              </div>
            )}
          </fieldset>
          <Preview input={v} />
        </div>
      </Dialog>
      {asking === "discard" && <ConfirmDialog title="Close without saving?" confirmLabel="Discard changes" onClose={() => setAsking(null)} onConfirm={onClose}>Your changes to this post have not been saved.</ConfirmDialog>}
      {asking === "delete" && post && (
        <ConfirmDialog title="Delete this post?" confirmLabel="Delete post" onClose={() => setAsking(null)} onConfirm={() => { onClose(); void attempt(deletePost(wid, post.id).then(() => toast("Post deleted")), "The post was not deleted. Try again."); }}>
          “{post.title}” will be removed from the planner for everyone.{published && " Anything already posted stays where it is."}
        </ConfirmDialog>
      )}
    </>
  );
}

function whatHappens(v: PostInput, channel: string | undefined, others: Platform[], owner: string) {
  const where = channel ? `#${channel}` : "the channel";
  if (!v.platforms.length) return "Pick where this goes and you’ll see here how it gets published.";
  const waiting = v.status === "scheduled" ? "" : "Nothing goes out until you set the status to Scheduled. ";
  if (!others.length) return `${waiting}At the scheduled time GM Updates posts this in ${where} by itself. It can take a few minutes.`;
  const places = joinNames(others.map(platformLabel));
  const also = v.platforms.includes("team") || channel ? ` That also puts it in ${where}.` : "";
  return `${waiting}GM Updates can’t post to ${places}. At the scheduled time ${owner === "you" ? "you get" : `${owner} gets`} a reminder, ${owner === "you" ? "post" : "posts"} it there by hand, then ${owner === "you" ? "press" : "presses"} Mark as published.${also}`;
}

function Notice({ post, state, action }: { post: Post; state: string; action: React.ReactNode }) {
  const { channels } = useWorkspace();
  const href = useHref();
  const channel = channels.find((c) => c.id === post.channelId);
  const at = post.scheduledAt ? dateTimeLabel(post.scheduledAt) : "";
  const box = "mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg px-3 py-2.5 text-sm";
  if (state === "published") return <p className={cn(box, "bg-brand-soft text-brand-ink")}><span>Published{post.publishedAt && ` ${dateTimeLabel(post.publishedAt)}`}. Duplicate it to post something similar again.</span>{channel && <Link href={href(`chat/${channel.id}`)} className="font-semibold underline underline-offset-2">Open #{channel.name}</Link>}</p>;
  if (state === "ready") return (
    <div className={cn(box, "bg-sun-soft text-sun-ink")}>
      <p className="min-w-56 flex-1"><strong>Ready to post.</strong> It was planned for {at}. Copy the text, post it on {joinNames(outside(post.platforms).map(platformLabel)) || "your platform"}, then mark it as published.</p>
      {action}
    </div>
  );
  if (state === "sending") return <p className={cn(box, "bg-sun-soft text-sun-ink")}>This was due {at} and goes out the next time the server checks. If it is still here in a few minutes, publish it yourself.</p>;
  if (state === "stuck") return <p className={cn(box, "bg-danger-soft text-danger")}>This was not published at {at}. Check the channel, then pick a new time or publish it now.</p>;
  return null;
}

function PlatformChoice({ value, error, onChange }: { value: Platform[]; error?: string; onChange: (p: Platform[]) => void }) {
  return (
    <div role="group" aria-labelledby="post-platforms" className="space-y-1.5">
      <p id="post-platforms" className="text-[13px] font-medium text-ink-2">Where it goes</p>
      <div className="flex flex-wrap gap-1.5">
        {PLATFORMS.map((p) => {
          const on = value.includes(p.id);
          return (
            <label key={p.id} className={cn("inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[13px] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand has-disabled:cursor-default", on ? "border-brand bg-brand-soft font-medium text-brand-ink" : "border-line-strong text-ink-2 hover:bg-sunken")}>
              <input type="checkbox" className="accent-brand" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== p.id) : PLATFORMS.map((x) => x.id).filter((x) => x === p.id || value.includes(x)))} />{p.label}
            </label>
          );
        })}
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
function Counts({ input }: { input: PostInput }) {
  const all = lengths(input);
  if (!all.length) return null;
  return (
    <ul aria-label="Length" className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs tabular-nums">
      {all.map((l) => <li key={l.id} className={l.used > l.max ? "font-semibold text-danger" : "text-ink-3"}>{l.label} {l.used.toLocaleString("en")} / {l.max.toLocaleString("en")}{l.used > l.max && `, ${(l.used - l.max).toLocaleString("en")} too many`}</li>)}
    </ul>
  );
}

function Preview({ input }: { input: PostInput }) {
  const { person } = useWorkspace();
  const [chosen, setChosen] = useState<Platform | null>(null);
  const shown = chosen && input.platforms.includes(chosen) ? chosen : input.platforms[0];
  const owner = person(input.ownerId);
  const text = input.body.trim();
  return (
    <section aria-label="Preview" className="min-w-0 space-y-2 self-start rounded-xl bg-sunken p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-medium text-ink-2">Preview</h3>
        {input.platforms.length > 1
          ? <Select aria-label="Preview for" className="h-7! w-auto! max-w-40 text-xs!" value={shown} onChange={(e) => setChosen(e.target.value as Platform)}>{input.platforms.map((p) => <option key={p} value={p}>{platformLabel(p)}</option>)}</Select>
          : shown && <span className="text-xs text-ink-3">{platformLabel(shown)}</span>}
      </div>
      <div className="rounded-lg bg-surface p-3">
        <div className="mb-2 flex items-center gap-2 text-[13px]"><Avatar person={owner} /><span className="truncate font-semibold">{owner.name}</span></div>
        {!input.title.trim() && !text && !input.mediaUrl ? <p className="text-[13px] text-ink-3">Start writing to see it here.</p>
          : shown === "team" ? <Markdown className="text-[13px]" text={postMessageText({ title: input.title.trim() || "Untitled", body: text, mediaUrl: input.mediaUrl })} />
          : <><p className="text-[13px] break-words whitespace-pre-wrap">{text || input.title}</p><Media key={input.mediaUrl} url={input.mediaUrl} /></>}
      </div>
      {shown && shown !== "team" && <p className="text-xs text-ink-3">Shows the words only. {platformLabel(shown)} adds its own layout, and Markdown marks such as ** stay visible there.</p>}
    </section>
  );
}
function Media({ url }: { url: string }) {
  const [broken, setBroken] = useState(false);
  if (!/^https?:\/\/[^/]+/.test(url)) return null;
  // eslint-disable-next-line @next/next/no-img-element -- any address the team pastes, shown only in this preview
  if (!broken && /\.(png|jpe?g|gif|webp|avif)(\?|#|$)/i.test(url)) return <img src={url} alt="Linked media" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="mt-2 max-h-56 w-full rounded-md object-contain" />;
  return <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex max-w-full items-center gap-1.5 text-[13px] text-brand-ink underline underline-offset-2"><ExternalLink className="size-3.5 shrink-0" aria-hidden /><span className="truncate">{url}</span></a>;
}

