import { useSyncExternalStore } from "react";
import { plainText } from "@/components/ui/markdown";
import type { Doc } from "@/lib/types";

export interface Node { doc: Doc; children: Node[] }
export const titleOf = (d: Pick<Doc, "title">) => d.title.trim() || "Untitled";

/** Every page appears exactly once: a missing parent or a loop of parents puts the page at the top level. */
export function buildTree(docs: Doc[]): Node[] {
  const sorted = [...docs].sort((a, b) => a.order - b.order);
  const ids = new Set(docs.map((d) => d.id));
  const kids = new Map<string | null, Doc[]>();
  for (const d of sorted) {
    const p = d.parentId && ids.has(d.parentId) && d.parentId !== d.id ? d.parentId : null;
    kids.set(p, [...(kids.get(p) ?? []), d]);
  }
  const seen = new Set<string>();
  const grow = (d: Doc): Node => {
    seen.add(d.id);
    return { doc: d, children: (kids.get(d.id) ?? []).filter((k) => !seen.has(k.id)).map(grow) };
  };
  const roots = (kids.get(null) ?? []).map(grow);
  for (const d of sorted) if (!seen.has(d.id)) roots.push(grow(d));
  return roots;
}
export const flatten = (nodes: Node[], depth = 0): { doc: Doc; depth: number }[] => nodes.flatMap((n) => [{ doc: n.doc, depth }, ...flatten(n.children, depth + 1)]);

export function withDescendants(docs: Doc[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const d of docs) if (d.parentId && out.has(d.parentId) && !out.has(d.id)) { out.add(d.id); grew = true; }
  }
  return out;
}
/** Parents from the top down, without the page itself. */
export function ancestors(docs: Doc[], id: string): Doc[] {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const out: Doc[] = [];
  const seen = new Set([id]);
  let p = byId.get(byId.get(id)?.parentId ?? "");
  while (p && !seen.has(p.id)) { seen.add(p.id); out.unshift(p); p = byId.get(p.parentId ?? ""); }
  return out;
}

export function searchDocs(docs: Doc[], q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = docs.filter((d) => { const all = `${d.title}\n${d.content}`.toLowerCase(); return words.every((w) => all.includes(w)); });
  const inTitle = (d: Doc) => words.every((w) => d.title.toLowerCase().includes(w));
  return hits
    .sort((a, b) => Number(inTitle(b)) - Number(inTitle(a)) || b.updatedAt - a.updatedAt)
    .map((doc) => {
      const text = plainText(doc.content);
      const at = Math.max(0, Math.min(...words.map((w) => { const i = text.toLowerCase().indexOf(w); return i < 0 ? Infinity : i; }), text.length));
      const from = at > 30 && at < text.length ? at - 30 : 0;
      return { doc, snippet: `${from ? "…" : ""}${text.slice(from, from + 110)}` };
    });
}

/** Each page has its own route, so the tree's state lives here and survives moving between pages. */
export type Mode = "write" | "read" | "split";
interface DocsUi { closed: ReadonlySet<string>; q: string; mode: Mode | null }
let ui: DocsUi = { closed: new Set(), q: "", mode: null };
const SERVER: DocsUi = ui;
const listeners = new Set<() => void>();
export const setDocsUi = (patch: Partial<DocsUi>) => { ui = { ...ui, ...patch }; listeners.forEach((l) => l()); };
export const useDocsUi = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => ui, () => SERVER);
export const setClosed = (ids: string[], shut: boolean) => {
  const closed = new Set(ui.closed);
  ids.forEach((id) => (shut ? closed.add(id) : closed.delete(id)));
  setDocsUi({ closed });
};
