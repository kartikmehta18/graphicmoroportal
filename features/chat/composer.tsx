"use client";
import { useState } from "react";
import { SendHorizontal, Smile } from "lucide-react";
import { MentionInput, useMentionInput } from "@/components/mention-input";
import { Button, IconButton } from "@/components/ui/controls";
import { plainText } from "@/components/ui/markdown";
import { Popover, useClosePopover } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import type { Channel } from "@/lib/types";
import { useMedia } from "./hooks";

const EMOJI = [..."😀😄😂🙂😉😍🤔😅😎😢😮😴👍👎👏🙌🙏💪👋🤝👀🎉🔥✨💡✅❌⏰📌📎📅🚀☕🌱⭐💚"];
export const MAX_LENGTH = 10_000;

export function EmojiGrid({ emoji, onPick, name }: { emoji: string[]; onPick: (e: string) => void; name: (e: string) => string }) {
  const close = useClosePopover();
  return (
    <div className="grid grid-cols-8">
      {emoji.map((e) => <button key={e} type="button" data-item aria-label={name(e)} onClick={() => { close(); onPick(e); }} className="flex size-8 items-center justify-center rounded-lg text-lg hover:bg-sunken focus-visible:bg-sunken">{e}</button>)}
    </div>
  );
}
function Tools({ hint }: { hint: boolean }) {
  const { insert, submit, canSubmit } = useMentionInput();
  return (
    <div className="flex items-center gap-2 px-1.5 pb-1.5">
      <Popover label="Emoji" className="p-1.5" trigger={(p) => <IconButton icon={Smile} label="Insert emoji" {...p} />}><EmojiGrid emoji={EMOJI} onPick={insert} name={(e) => `Insert ${e}`} /></Popover>
      {hint && <p className="hidden truncate text-xs text-ink-3 sm:block">Enter to send, Shift+Enter for a new line, @ to mention</p>}
      <Button size="sm" variant="primary" icon={SendHorizontal} className="ml-auto" disabled={!canSubmit} onClick={submit}>Send</Button>
    </div>
  );
}

interface Unsent { id: number; text: string; mentions: string[] }
/** Clears at once and sends in the background. Anything that fails stays listed above the box so no text is lost. */
export function Composer({ channel, label, placeholder, onSend, autoFocus, compact }: {
  channel: Channel; label: string; placeholder: string; onSend: (text: string, mentions: string[]) => Promise<unknown>; autoFocus?: boolean; compact?: boolean;
}) {
  const touch = useMedia("(pointer: coarse)");
  const [unsent, setUnsent] = useState<Unsent[]>([]);
  const send = async (text: string, mentions: string[]) => {
    if (await attempt(onSend(text, mentions).then(() => true), "Your message was not sent.")) return;
    setUnsent((u) => [...u, { id: (u.at(-1)?.id ?? 0) + 1, text, mentions }]);
  };
  const drop = (id: number) => setUnsent((u) => u.filter((x) => x.id !== id));
  return (
    <div className={`shrink-0 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${compact ? "px-3" : "px-4 sm:px-6"}`}>
      {unsent.map((u) => (
        <div key={u.id} role="alert" className="mb-1.5 flex items-center gap-2 rounded-lg bg-danger-soft py-1 pr-1 pl-3 text-[13px]">
          <p className="min-w-0 flex-1 truncate"><span className="font-medium text-danger">Not sent:</span> {plainText(u.text)}</p>
          <Button size="sm" variant="ghost" onClick={() => { drop(u.id); void send(u.text, u.mentions); }}>Try again</Button>
          <Button size="sm" variant="ghost" onClick={() => drop(u.id)}>Discard</Button>
        </div>
      ))}
      <MentionInput label={label} placeholder={placeholder} autoFocus={autoFocus && !touch} submitOnEnter={!touch} audience={channel.private ? channel.memberIds : undefined}
        footer={<Tools hint={!compact && !touch} />}
        onSubmit={async (text, mentions) => {
          if (text.length > MAX_LENGTH) { toast(`Messages can be up to ${MAX_LENGTH.toLocaleString()} characters. Shorten this one or put it in a doc.`, { tone: "error" }); return false; }
          void send(text, mentions);
        }} />
    </div>
  );
}
