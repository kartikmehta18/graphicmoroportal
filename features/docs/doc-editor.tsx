"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Bold, Check, ChevronRight, Code, Columns2, Copy, Download, Eye, Heading1, Heading2, Heading3, Italic, Link2, List, ListChecks, ListOrdered, Loader2, MoreHorizontal, Pencil, TextQuote, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button, IconButton, Tabs } from "@/components/ui/controls";
import { Markdown } from "@/components/ui/markdown";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { createDocument, updateDocument } from "@/lib/data/docs";
import { ago } from "@/lib/dates";
import { useHref } from "@/lib/nav";
import type { Doc } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { useMinute } from "../time/clock";
import { DocMenuItems, type DocActions } from "./doc-tree";
import { safeName, saveFile } from "./files";
import { applyFormat, continueBlock, toggleCheckbox, type Change, type Format } from "./markdown-edit";
import { ancestors, setDocsUi, titleOf, useDocsUi, type Mode } from "./model";
import { useDraft, type SaveState } from "./use-draft";

const TOOLS: { id: Format; label: string; keys: string; icon: LucideIcon; gap?: boolean }[] = [
  { id: "bold", label: "Bold", keys: "Ctrl+B", icon: Bold },
  { id: "italic", label: "Italic", keys: "Ctrl+I", icon: Italic },
  { id: "code", label: "Code", keys: "Ctrl+E", icon: Code },
  { id: "link", label: "Link", keys: "select text, then Ctrl+K", icon: Link2 },
  { id: "h1", label: "Large heading", keys: "Ctrl+Alt+1", icon: Heading1, gap: true },
  { id: "h2", label: "Medium heading", keys: "Ctrl+Alt+2", icon: Heading2 },
  { id: "h3", label: "Small heading", keys: "Ctrl+Alt+3", icon: Heading3 },
  { id: "numbers", label: "Numbered list", keys: "Ctrl+Shift+7", icon: ListOrdered, gap: true },
  { id: "bullets", label: "Bulleted list", keys: "Ctrl+Shift+8", icon: List },
  { id: "checklist", label: "Checklist", keys: "Ctrl+Shift+9", icon: ListChecks },
  { id: "quote", label: "Quote", keys: "Ctrl+Shift+.", icon: TextQuote },
];
function shortcut(e: KeyboardEvent, hasSelection: boolean): Format | null {
  if (!(e.ctrlKey || e.metaKey)) return null;
  if (e.altKey) return ({ Digit1: "h1", Digit2: "h2", Digit3: "h3" } as Record<string, Format>)[e.code] ?? null;
  if (e.shiftKey) return ({ Digit7: "numbers", Digit8: "bullets", Digit9: "checklist", Period: "quote" } as Record<string, Format>)[e.code] ?? null;
  const k = e.key.toLowerCase();
  // Without a selection Ctrl+K stays the workspace search.
  if (k === "k") return hasSelection ? "link" : null;
  return ({ b: "bold", i: "italic", e: "code" } as Record<string, Format>)[k] ?? null;
}

const WIDE = "(min-width: 768px)";
const useWide = () => useSyncExternalStore((cb) => { const m = window.matchMedia(WIDE); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); }, () => window.matchMedia(WIDE).matches, () => true);

function SaveNote({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === "failed") return <span role="alert" className="flex items-center gap-1.5 text-xs text-danger"><TriangleAlert className="size-3.5" aria-hidden />Not saved. Trying again soon.<button type="button" className="font-medium underline underline-offset-2" onClick={onRetry}>Try now</button></span>;
  if (state === "too-long") return <span role="alert" className="flex items-center gap-1.5 text-xs text-danger"><TriangleAlert className="size-3.5" aria-hidden />Too long to save. Move part of it to another page.</span>;
  const text = { saved: "Saved", saving: "Saving", unsaved: "Unsaved changes", conflict: "Not saved" }[state];
  return <span data-testid="save-state" className="flex items-center gap-1.5 text-xs whitespace-nowrap text-ink-3">{state === "saved" ? <Check className="size-3.5" aria-hidden /> : state === "saving" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : state === "conflict" ? <TriangleAlert className="size-3.5 text-danger" aria-hidden /> : null}{text}</span>;
}

export function DocEditor({ doc, docs, fresh, actions }: { doc: Doc; docs: Doc[]; /** Just created here: put the cursor in the title. */ fresh: boolean; actions: DocActions }) {
  const { wid, uid, spaces, person } = useWorkspace();
  const router = useRouter();
  const href = useHref();
  const wide = useWide();
  const ui = useDocsUi();
  useMinute();
  const draft = useDraft(wid, doc, () => router.push(href(`docs/${doc.id}`)));
  const { title, content, state } = draft;
  // Until someone picks a mode: empty pages open ready to type, written pages open ready to read.
  const [firstMode] = useState<Mode>(() => (fresh || !doc.content.trim() ? "write" : "read"));
  const picked = ui.mode ?? firstMode;
  const [showTheirs, setShowTheirs] = useState(false);
  const mode: Mode = picked === "split" && !wide ? "write" : picked;
  const titleBox = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (fresh) titleBox.current?.focus(); }, [fresh]);

  const change = (c: Change) => {
    const el = box.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(c.from, c.to);
    // execCommand keeps the browser's own undo history; the fallback does not.
    const done = c.insert ? document.execCommand("insertText", false, c.insert) : c.from === c.to || document.execCommand("delete");
    if (!done) { el.setRangeText(c.insert, c.from, c.to, "end"); draft.set("content", el.value); }
    requestAnimationFrame(() => el.setSelectionRange(c.start, c.end));
  };
  const selected = () => { const el = box.current!; return { text: el.value, start: el.selectionStart, end: el.selectionEnd }; };
  const saveKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); draft.save(); } };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const sel = selected();
    const f = shortcut(e, sel.start !== sel.end);
    if (f) { e.preventDefault(); e.stopPropagation(); change(applyFormat(sel, f)); return; }
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const c = continueBlock(sel);
      if (c) { e.preventDefault(); change(c); }
    }
  };
  const asFile = `# ${titleOf({ title })}\n\n${content}\n`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(asFile); toast("Copied as Markdown"); } catch { toast("Your browser blocked copying. Download the page instead.", { tone: "error" }); }
  };
  const saveCopy = async () => {
    const id = await attempt(createDocument(wid, { title: `${titleOf({ title })} (my version)`, content, parentId: doc.parentId, spaceId: doc.spaceId }));
    if (id) { draft.takeTheirs(); router.push(href(`docs/${id}`)); }
  };
  const editing = mode !== "read";
  const trail = ancestors(docs, doc.id);
  const who = doc.updatedBy === uid ? "you" : person(doc.updatedBy).name;
  const pick = (m: Mode) => setDocsUi({ mode: m });

  return (
    <section aria-label={titleOf({ title })} className="flex min-w-0 flex-1 flex-col" onKeyDown={saveKey}>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-surface px-3 py-1.5 sm:px-4">
        {editing && (
          <div role="toolbar" aria-label="Formatting" className="order-last -mx-1 flex w-full items-center overflow-x-auto xl:order-none xl:w-auto">
            {TOOLS.map((t) => <IconButton key={t.id} icon={t.icon} label={`${t.label} (${t.keys})`} className={cn(t.gap && "ml-2")} onPointerDown={(e) => e.preventDefault()} onClick={() => change(applyFormat(selected(), t.id))} />)}
          </div>
        )}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
          <SaveNote state={state} onRetry={() => draft.save()} />
          <Tabs label="Page mode" value={mode} onChange={pick} items={[{ id: "write" as Mode, label: "Write", icon: Pencil }, { id: "read" as Mode, label: "Read", icon: Eye }, ...(wide ? [{ id: "split" as Mode, label: "Side by side", icon: Columns2 }] : [])]} />
          <Menu label="Page options" align="end" trigger={(p) => <IconButton {...p} icon={MoreHorizontal} label="Page options" />}>
            <MenuItem icon={Copy} onSelect={() => void copy()}>Copy as Markdown</MenuItem>
            <MenuItem icon={Download} onSelect={() => saveFile(`${safeName(title)}.md`, asFile, "text/markdown;charset=utf-8")}>Download .md</MenuItem>
            <MenuSeparator /><DocMenuItems doc={doc} actions={actions} />
          </Menu>
        </div>
      </div>

      {state === "conflict" && (
        <div role="alert" className="shrink-0 border-b border-line bg-sun-soft px-4 py-3 text-sm text-sun-ink">
          <p className="font-medium">{doc.updatedBy === uid ? "You changed this page in another window" : `${person(doc.updatedBy).name} changed this page`} while you were writing here.</p>
          <p>Your text is not saved. Choose which version to keep.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => { setShowTheirs(false); draft.keepMine(); }}>Keep mine, replace theirs</Button>
            <Button size="sm" onClick={() => { setShowTheirs(false); draft.takeTheirs(); }}>Use theirs, drop mine</Button>
            <Button size="sm" onClick={() => void saveCopy()}>Save mine as a new page</Button>
            <Button size="sm" variant="ghost" aria-expanded={showTheirs} onClick={() => setShowTheirs(!showTheirs)}>{showTheirs ? "Hide their version" : "See their version"}</Button>
          </div>
          {showTheirs && <div className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-line bg-surface p-4 text-ink"><p className="mb-2 font-display text-lg font-semibold">{titleOf(doc)}</p><Markdown text={doc.content} /></div>}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto bg-surface">
        <div className={cn("mx-auto px-4 py-6 sm:px-8", mode === "split" ? "max-w-6xl" : "max-w-3xl")}>
          {trail.length > 0 && (
            <nav aria-label="Parent pages" className="mb-1 flex flex-wrap items-center gap-1 text-[13px] text-ink-3">
              {trail.map((p) => <span key={p.id} className="inline-flex min-w-0 items-center gap-1"><Link href={href(`docs/${p.id}`)} className="max-w-48 truncate hover:text-ink hover:underline">{titleOf(p)}</Link><ChevronRight className="size-3.5" aria-hidden /></span>)}
            </nav>
          )}
          {editing ? (
            <input ref={titleBox} value={title} maxLength={200} aria-label="Page title" placeholder="Untitled" onChange={(e) => draft.set("title", e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); box.current?.focus(); } }}
              className="w-full bg-transparent font-display text-3xl leading-tight font-semibold outline-none" />
          ) : <h2 className="font-display text-3xl leading-tight font-semibold [overflow-wrap:anywhere]">{titleOf({ title })}</h2>}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line pb-3 text-[13px] text-ink-3">
            <span title={format(doc.updatedAt, "d MMM yyyy, h:mm a")}>Last edited by {who}, {ago(doc.updatedAt)}</span>
            {spaces.length > 0 && (
              <label className="flex items-center gap-1.5">Space
                <select value={spaces.some((s) => s.id === doc.spaceId) ? doc.spaceId! : ""} onChange={(e) => void attempt(updateDocument(wid, doc.id, { spaceId: e.target.value || null }))} className="max-w-44 truncate rounded-md border border-line bg-surface px-1.5 py-0.5 text-ink-2 hover:border-line-strong">
                  <option value="">None</option>
                  {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}
          </div>
          <div className={cn("pt-4", mode === "split" && "grid grid-cols-2 gap-8")}>
            {editing && (
              <textarea ref={box} value={content} aria-label="Page text" placeholder="Start writing. Select text and use the buttons above, or type Markdown." spellCheck
                onChange={(e) => draft.set("content", e.target.value)} onKeyDown={onKeyDown}
                className={cn("block min-h-[55vh] w-full resize-none bg-transparent leading-relaxed outline-none [field-sizing:content]", mode === "split" ? "border-r border-line pr-8 font-mono text-[13px]" : "text-[15px]")} />
            )}
            {mode !== "write" && (content.trim()
              ? <Markdown text={content} className="text-[15px] leading-relaxed" onToggle={(line) => draft.set("content", toggleCheckbox(content, line))} />
              : <p className="text-ink-3">{mode === "read" ? <>This page is empty. <button type="button" className="font-medium text-brand-ink underline underline-offset-2" onClick={() => pick("write")}>Start writing</button></> : "What you write shows here."}</p>)}
          </div>
        </div>
      </div>
    </section>
  );
}
