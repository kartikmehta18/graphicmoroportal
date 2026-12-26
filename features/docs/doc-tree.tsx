"use client";
import Link from "next/link";
import { ChevronDown, ChevronRight, FileText, FolderInput, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { IconButton } from "@/components/ui/controls";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { useHref } from "@/lib/nav";
import type { Doc } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { ancestors, buildTree, searchDocs, setClosed, setDocsUi, titleOf, useDocsUi, type Node } from "./model";

export interface DocActions { add: (parent: Doc | null) => void; rename: (d: Doc) => void; move: (d: Doc) => void; remove: (d: Doc) => void }

export function DocMenuItems({ doc, actions }: { doc: Doc; actions: DocActions }) {
  const { isAdmin, uid } = useWorkspace();
  return (
    <>
      <MenuItem icon={Plus} onSelect={() => actions.add(doc)}>Add a page inside</MenuItem>
      <MenuItem icon={Pencil} onSelect={() => actions.rename(doc)}>Rename</MenuItem>
      <MenuItem icon={FolderInput} onSelect={() => actions.move(doc)}>Move</MenuItem>
      {(isAdmin || doc.createdBy === uid) && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => actions.remove(doc)}>Delete page</MenuItem></>}
    </>
  );
}

export function DocTree({ docs, did, actions, onOpen }: { docs: Doc[]; did?: string; actions: DocActions; onOpen?: () => void }) {
  const { closed, q } = useDocsUi();
  const href = useHref();
  const hits = q.trim() ? searchDocs(docs, q) : null;
  const open = (d: Doc) => { setClosed(ancestors(docs, d.id).map((a) => a.id), false); onOpen?.(); };

  const row = (n: Node, depth: number) => {
    const d = n.doc;
    const shut = closed.has(d.id);
    return (
      <li key={d.id}>
        <div className={cn("group flex items-center rounded-lg pr-1", d.id === did ? "bg-brand-soft text-brand-ink" : "text-ink-2 hover:bg-sunken hover:text-ink")} style={{ paddingLeft: Math.min(depth, 8) * 14 }}>
          {n.children.length ? (
            <button type="button" aria-expanded={!shut} aria-label={`${shut ? "Show" : "Hide"} pages inside ${titleOf(d)}`} className="inline-flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-line/60" onClick={() => setClosed([d.id], !shut)}>
              {shut ? <ChevronRight className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
            </button>
          ) : <span className="inline-flex size-7 shrink-0 items-center justify-center"><FileText className="size-3.5 opacity-60" aria-hidden /></span>}
          <Link href={href(`docs/${d.id}`)} onClick={onOpen} aria-current={d.id === did ? "page" : undefined} title={titleOf(d)} className={cn("min-w-0 flex-1 truncate py-1.5 pr-1 text-[13.5px]", d.id === did && "font-medium")}>{titleOf(d)}</Link>
          <span className="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100">
            <Menu label={`Options for ${titleOf(d)}`} align="end" trigger={(p) => <IconButton {...p} icon={MoreHorizontal} label={`Options for ${titleOf(d)}`} className="size-7" />}>
              <DocMenuItems doc={d} actions={actions} />
            </Menu>
          </span>
        </div>
        {n.children.length > 0 && !shut && <ul>{n.children.map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <nav aria-label="Pages" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <Search className="size-4 shrink-0 text-ink-3" aria-hidden />
        <input type="search" value={q} onChange={(e) => setDocsUi({ q: e.target.value })} aria-label="Search pages" placeholder="Search titles and text" className="h-7 min-w-0 flex-1 bg-transparent text-[13.5px] outline-none [&::-webkit-search-cancel-button]:hidden" />
        {q && <IconButton icon={X} label="Clear search" className="size-7" onClick={() => setDocsUi({ q: "" })} />}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {hits ? (
          <>
            <p role="status" className="px-2 pb-1 text-xs text-ink-3">{hits.length === 1 ? "1 page" : `${hits.length} pages`}</p>
            <ul className="space-y-px">
              {hits.map(({ doc: d, snippet }) => (
                <li key={d.id}>
                  <Link href={href(`docs/${d.id}`)} onClick={() => open(d)} aria-current={d.id === did ? "page" : undefined} className={cn("block rounded-lg px-2 py-1.5 hover:bg-sunken", d.id === did && "bg-brand-soft")}>
                    <span className="block truncate text-[13.5px] font-medium">{titleOf(d)}</span>
                    {snippet && <span className="line-clamp-2 text-xs text-ink-3">{snippet}</span>}
                  </Link>
                </li>
              ))}
            </ul>
            {!hits.length && <p className="px-2 text-[13px] text-ink-3">No page has these words. Try fewer or shorter words.</p>}
          </>
        ) : docs.length ? <ul className="space-y-px">{buildTree(docs).map((n) => row(n, 0))}</ul> : <p className="px-2 py-1 text-[13px] text-ink-3">Pages you add show up here.</p>}
      </div>
    </nav>
  );
}
