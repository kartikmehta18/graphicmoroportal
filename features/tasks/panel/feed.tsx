"use client";
import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, Pencil, SendHorizontal, Trash2 } from "lucide-react";
import { MentionInput, useMentionInput } from "@/components/mention-input";
import { Avatar } from "@/components/ui/avatar";
import { Button, ErrorNote, IconButton, Tabs } from "@/components/ui/controls";
import { Markdown } from "@/components/ui/markdown";
import { ConfirmDialog, Menu, MenuItem } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { activityCol, addComment, commentsCol, deleteComment, editComment } from "@/lib/data/tasks";
import { dateTimeLabel } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import type { Activity, Comment, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { Section } from "./parts";

const MAX = 10_000; // firestore.rules refuses longer comments
const fits = (text: string) => { if (text.length > MAX) toast(`Comments can be up to ${MAX.toLocaleString()} characters.`, { tone: "error" }); return text.length <= MAX; };

export function Feed({ task }: { task: Task }) {
  const { wid } = useWorkspace();
  const comments = useLiveQuery<Comment>(`comments/${wid}/${task.id}`, () => commentsCol(wid, task.id));
  const history = useLiveQuery<Activity>(`activity/${wid}/${task.id}`, () => activityCol(wid, task.id));
  const [show, setShow] = useState<"all" | "comments">("all");
  const items = [
    ...comments.data.map((comment) => ({ id: comment.id, at: comment.createdAt, comment, event: null })),
    ...(show === "all" ? history.data.map((event) => ({ id: event.id, at: event.createdAt, comment: null, event })) : []),
  ].sort((a, b) => a.at - b.at);
  return (
    <Section title="Activity" action={<Tabs label="What to show" value={show} onChange={setShow} items={[{ id: "all", label: "Everything" }, { id: "comments", label: `Comments${comments.data.length ? ` (${comments.data.length})` : ""}` }]} />}>
      {(comments.error || history.error) && <ErrorNote>Comments and history did not load. Close this task and open it again.</ErrorNote>}
      <ol className="mt-2 space-y-2.5">
        {items.map((x) => (x.comment ? <CommentRow key={x.id} task={task} comment={x.comment} /> : <EventRow key={x.id} event={x.event} />))}
      </ol>
      {show === "comments" && !comments.loading && !comments.data.length && <p className="py-2 text-sm text-ink-3">No comments yet. Write the first one below.</p>}
    </Section>
  );
}
function EventRow({ event }: { event: Activity }) {
  const { person } = useWorkspace();
  return (
    <li className="flex items-baseline gap-2.5 text-[13px] text-ink-3">
      <span aria-hidden className="flex w-6 shrink-0 justify-center self-center"><span className="size-1.5 rounded-full bg-line-strong" /></span>
      <span className="min-w-0 flex-1 break-words"><span className="font-medium text-ink-2">{person(event.actorId).name}</span> {event.text}</span>
      <time className="shrink-0 text-xs">{dateTimeLabel(event.createdAt)}</time>
    </li>
  );
}
function CommentRow({ task, comment }: { task: Task; comment: Comment }) {
  const { wid, uid, isAdmin, person } = useWorkspace();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const author = person(comment.authorId);
  const own = comment.authorId === uid;
  return (
    <li className="flex gap-2.5">
      <Avatar person={author} />
      <div className="min-w-0 flex-1 rounded-xl bg-surface px-3 py-2 ring-1 ring-line">
        <div className="flex min-h-6 items-center gap-2 text-[13px]">
          <span className="truncate font-semibold">{author.name}</span>
          <time className="shrink-0 text-xs text-ink-3">{dateTimeLabel(comment.createdAt)}{comment.editedAt ? ", edited" : ""}</time>
          {(own || isAdmin) && !editing && (
            <Menu label="Comment options" align="end" wrapperClassName="ml-auto" trigger={(p) => <IconButton icon={MoreHorizontal} label={`Options for ${own ? "your" : `${author.name}’s`} comment`} className="size-6" {...p} />}>
              {own && <MenuItem icon={Pencil} onSelect={() => setEditing(true)}>Edit</MenuItem>}
              <MenuItem icon={Trash2} danger onSelect={() => setRemoving(true)}>Delete</MenuItem>
            </Menu>
          )}
        </div>
        {editing ? (
          <div className="mt-1">
            <MentionInput autoFocus label="Edit comment" placeholder="Write a comment" initialText={comment.text} onCancel={() => setEditing(false)}
              onSubmit={async (text) => {
                if (!fits(text) || !(await attempt(editComment(wid, task.id, comment.id, text).then(() => true)))) return false;
                setEditing(false);
              }}
              footer={<div className="flex justify-end gap-2 p-1.5"><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button><SubmitButton label="Save" /></div>} />
          </div>
        ) : <Markdown text={comment.text} className="text-sm" />}
      </div>
      {removing && <ConfirmDialog title="Delete this comment?" confirmLabel="Delete comment" onConfirm={() => deleteComment(wid, task.id, comment.id)} onClose={() => setRemoving(false)}>It disappears for everyone and cannot be brought back.</ConfirmDialog>}
    </li>
  );
}
function SubmitButton({ label }: { label: string }) {
  const { submit, canSubmit } = useMentionInput();
  return <Button size="sm" variant="primary" icon={label === "Comment" ? SendHorizontal : undefined} disabled={!canSubmit} onClick={submit}>{label}</Button>;
}

/** Comments that were being written when a panel closed, by task. */
const unsent = new Map<string, string>();

export function Composer({ task, onLeave, onSent }: { task: Task; onLeave: () => void; onSent: () => void }) {
  const { wid } = useWorkspace();
  const box = useRef<HTMLDivElement>(null);
  const [initial] = useState(() => unsent.get(task.id) ?? "");
  useEffect(() => {
    const input = box.current?.querySelector("textarea");
    return () => {
      if (input?.value.trim()) unsent.set(task.id, input.value);
      else unsent.delete(task.id);
    };
  }, [task.id]);
  return (
    <div ref={box} className="shrink-0 border-t border-line bg-canvas px-4 py-2.5 sm:px-6">
      <MentionInput label="Comment" placeholder="Write a comment. Type @ to mention someone." initialText={initial} onCancel={onLeave}
        onSubmit={async (text, mentions) => {
          if (!fits(text) || !(await attempt(addComment(wid, task, text, mentions).then(() => true)))) return false;
          onSent();
        }}
        footer={<div className="flex items-center justify-between gap-2 px-3 pb-1.5 text-xs text-ink-3"><span className="max-sm:invisible">Enter sends, Shift+Enter adds a line</span><SubmitButton label="Comment" /></div>} />
    </div>
  );
}
