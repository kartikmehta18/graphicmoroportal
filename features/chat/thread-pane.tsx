"use client";
import { doc } from "firebase/firestore";
import { ArrowDown, X } from "lucide-react";
import { Button, EmptyState, ErrorNote, IconButton, Spinner } from "@/components/ui/controls";
import { messagesCol, repliesCol, sendReply } from "@/lib/data/chat";
import { useLiveDoc } from "@/lib/live";
import type { Channel, Message } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { Composer } from "./composer";
import { useChannelLabel, useMedia, useMessages, useStickyScroll } from "./hooks";
import { Feed, MessageRow, repliesLabel } from "./message-row";

/** `known` is the parent when the conversation already has it loaded; older ones are fetched. */
export function ThreadPane({ channel, id, known, canPost, onClose }: { channel: Channel; id: string; known: Message | null; canPost: boolean; onClose: () => void }) {
  const { wid } = useWorkspace();
  const { hashed } = useChannelLabel();
  const mouse = useMedia("(pointer: fine)");
  const fetched = useLiveDoc<Message>(known ? null : `thread/${channel.id}/${id}`, () => doc(messagesCol(wid, channel.id), id));
  const parent = known ?? fetched.data;
  const { items, ready, loading, error, hasMore, loadMore } = useMessages(`replies/${channel.id}/${id}`, () => repliesCol(wid, channel.id, id));
  const { boxRef, innerRef, onScroll, toBottom, hasNew } = useStickyScroll(items, ready && !!parent, "[data-none]");
  return (
    <section aria-label="Thread" className="flex min-h-0 w-full flex-col bg-surface @3xl:w-88 @3xl:shrink-0 @3xl:border-l @3xl:border-line">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line pr-2 pl-4 sm:pl-6 @3xl:pl-4">
        <h2 className="font-display font-semibold">Thread</h2><span className="min-w-0 flex-1 truncate text-[13px] text-ink-3">{hashed(channel)}</span>
        <IconButton icon={X} label="Close thread" onClick={onClose} />
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={boxRef} onScroll={onScroll} tabIndex={0} role="log" aria-label="Thread messages" className="h-full overflow-y-auto [overflow-anchor:none]">
          <div ref={innerRef} className="pt-2 pb-3">
            {parent ? (
              <>
                <MessageRow m={parent} channel={channel} />
                <div className="mt-3 mb-1 flex items-center gap-3 px-4 text-xs text-ink-3 sm:px-6">{items.length ? (hasMore ? "Latest replies" : repliesLabel(items.length)) : ready ? "No replies yet" : "Loading replies"}<span className="h-px flex-1 bg-line" /></div>
                {error && <div className="px-4"><ErrorNote>The replies could not be loaded. Reload the page to try again.</ErrorNote></div>}
                {hasMore && <div className="py-1 text-center"><Button size="sm" variant="ghost" busy={loading} onClick={loadMore}>Load earlier replies</Button></div>}
                <Feed items={items} channel={channel} parentId={id} />
              </>
            ) : fetched.loading ? <Spinner label="Opening thread" /> : <EmptyState title="This message was deleted">Close the thread to go back to the conversation.</EmptyState>}
          </div>
        </div>
        {hasNew && <Button size="sm" variant="primary" icon={ArrowDown} className="absolute bottom-3 left-1/2 -translate-x-1/2 shadow-pop" onClick={toBottom}>New replies</Button>}
      </div>
      {parent && canPost && <Composer compact autoFocus={mouse} channel={channel} label="Reply in thread" placeholder="Reply" onSend={(text, mentions) => { toBottom(); return sendReply(wid, channel, parent, text, mentions); }} />}
    </section>
  );
}
