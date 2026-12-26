"use client";
import { createContext, use, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/workspace-context";
import { Avatar } from "./ui/avatar";

interface MentionInputActions { submit: () => void; canSubmit: boolean; insert: (s: string) => void }
const ActionsContext = createContext<MentionInputActions>({ submit: () => {}, canSubmit: false, insert: () => {} });
/** For components placed in the `footer` of a MentionInput: send, insert an emoji, etc. */
export const useMentionInput = () => use(ActionsContext);

/**
 * Text box with @mentions, used by chat, threads and comments.
 * People see "@Asha Rao"; the submitted text holds "@[Asha Rao](uid)", which Markdown renders as a chip.
 */
export function MentionInput({ placeholder, onSubmit, initialText = "", submitOnEnter = true, autoFocus, audience, footer, label, onCancel }: {
  placeholder: string;
  label: string;
  /** Return false (or reject) to keep the text in the box. */
  onSubmit: (text: string, mentions: string[]) => Promise<unknown> | void;
  initialText?: string;
  submitOnEnter?: boolean;
  autoFocus?: boolean;
  /** Limits who can be mentioned, e.g. to a private channel's members. */
  audience?: string[];
  /** Toolbar under the text. Components in it can call useMentionInput(). */
  footer?: ReactNode;
  onCancel?: () => void;
}) {
  const { members, uid } = useWorkspace();
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(() => initialText.replace(/@\[([^\]]+)\]\([\w-]+\)/g, "@$1"));
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState<{ from: number; q: string } | null>(null);
  const [index, setIndex] = useState(0);
  const people = members.filter((m) => m.id !== uid && (!audience || audience.includes(m.id)));
  const found = query ? people.filter((m) => m.name.toLowerCase().includes(query.q.toLowerCase())).slice(0, 6) : [];

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  const change = (value: string, caret: number) => {
    setText(value);
    const m = /(?:^|\s)@([^\s@]{0,30})$/.exec(value.slice(0, caret));
    setQuery(m ? { from: caret - m[1].length - 1, q: m[1] } : null);
    setIndex(0);
  };
  const replace = (from: number, to: number, s: string) => {
    setText(text.slice(0, from) + s + text.slice(to));
    setQuery(null);
    requestAnimationFrame(() => { box.current?.focus(); box.current?.setSelectionRange(from + s.length, from + s.length); });
  };
  const choose = (name: string) => query && replace(query.from, query.from + 1 + query.q.length, `@${name} `);
  const insert = (s: string) => { const el = box.current; replace(el?.selectionStart ?? text.length, el?.selectionEnd ?? text.length, s); };

  const submit = async () => {
    if (!text.trim() || busy) return;
    const mentions = new Set<string>();
    let out = text;
    // Longest names first so "@Sam Lee" is not read as "@Sam".
    for (const m of [...people].sort((a, b) => b.name.length - a.name.length)) {
      const token = `@${m.name}`;
      if (out.includes(token)) { mentions.add(m.id); out = out.replaceAll(token, `@[${m.name.replace(/[[\]]/g, "")}](${m.id})`); }
    }
    setBusy(true);
    try {
      if ((await onSubmit(out.trim(), [...mentions])) !== false) setText("");
    } catch { /* the caller reports it; the text stays */ } finally {
      setBusy(false);
      const at = document.activeElement; // unless they went on to something else while it was sending
      if (!at || at === document.body || box.current?.parentElement?.contains(at)) box.current?.focus();
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (found.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); choose(found[index].name); return; }
      if (e.key === "Escape") { e.stopPropagation(); setQuery(null); return; }
    }
    if (e.key === "Escape" && onCancel) { e.stopPropagation(); onCancel(); }
    if (e.key === "Enter" && (submitOnEnter ? !e.shiftKey : e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); }
  };
  return (
    <div className="relative rounded-xl border border-line-strong bg-surface focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
      {found.length > 0 && (
        <ul role="listbox" aria-label="Teammates" className="animate-pop absolute bottom-full left-0 z-20 mb-1 w-64 rounded-xl border border-line bg-surface p-1 shadow-pop">
          {found.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === index} onPointerDown={(e) => { e.preventDefault(); choose(m.name); }} className={cn("flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm", i === index && "bg-sunken")}>
              <Avatar person={m} />{m.name}
            </li>
          ))}
        </ul>
      )}
      <textarea ref={box} rows={1} autoFocus={autoFocus} aria-label={label} placeholder={placeholder} value={text} readOnly={busy}
        onChange={(e) => change(e.target.value, e.target.selectionStart)} onKeyDown={onKeyDown} onBlur={() => setQuery(null)}
        className="block w-full resize-none bg-transparent px-3 py-2.5 text-sm leading-relaxed outline-none" />
      <ActionsContext value={{ submit, canSubmit: !!text.trim() && !busy, insert }}>{footer}</ActionsContext>
    </div>
  );
}
