"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FileText, PanelLeft, Plus } from "lucide-react";
import { NameDialog } from "@/components/shell/name-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { Button, EmptyState, ErrorNote, Field, Select, Spinner } from "@/components/ui/controls";
import { plainText } from "@/components/ui/markdown";
import { ConfirmDialog, Dialog } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { col } from "@/lib/data/core";
import { createDocument, deleteDocument, updateDocument } from "@/lib/data/docs";
import { ago } from "@/lib/dates";
import { useLiveQuery } from "@/lib/live";
import { useHref } from "@/lib/nav";
import type { Doc } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { useMinute } from "../time/clock";
import { DocEditor } from "./doc-editor";
import { DocTree, type DocActions } from "./doc-tree";
import { ancestors, buildTree, flatten, setClosed, setDocsUi, titleOf, useDocsUi, withDescendants } from "./model";
import { markDeleted } from "./use-draft";

type Dlg = { kind: "rename" | "move" | "delete"; doc: Doc } | { kind: "pages" };
/** Pages made in this visit; they open ready to type. */
const fresh = new Set<string>();

export function DocsPage() {
  const { did } = useParams<{ did?: string }>();
  const { wid } = useWorkspace();
  const router = useRouter();
  const href = useHref();
  const ui = useDocsUi();
  const { data: docs, loading, error } = useLiveQuery<Doc>(`docs/${wid}`, () => col(wid, "docs"));
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [busy, setBusy] = useState(false);
  const doc = docs.find((d) => d.id === did);

  const add = async (parent: Doc | null) => {
    setBusy(true);
    const id = await attempt(createDocument(wid, { parentId: parent?.id ?? null, spaceId: parent?.spaceId ?? null }), "The page was not created. Check your connection and try again.");
    setBusy(false);
    if (!id) return;
    fresh.add(id);
    if (parent) setClosed([parent.id, ...ancestors(docs, parent.id).map((a) => a.id)], false);
    setDocsUi({ q: "", ...(ui.mode === "read" ? { mode: "write" } : {}) });
    setDlg(null);
    router.push(href(`docs/${id}`));
  };
  const actions: DocActions = {
    add: (p) => void add(p), rename: (d) => setDlg({ kind: "rename", doc: d }), move: (d) => setDlg({ kind: "move", doc: d }), remove: (d) => setDlg({ kind: "delete", doc: d }),
  };
  const inside = dlg?.kind === "delete" ? docs.filter((d) => d.parentId === dlg.doc.id).length : 0;

  return (
    <>
      <PageHeader title="Docs" actions={<>
        <Button size="sm" icon={PanelLeft} className="lg:hidden" onClick={() => setDlg({ kind: "pages" })}>Pages</Button>
        <Button size="sm" variant="primary" icon={Plus} busy={busy} onClick={() => void add(null)}>New page</Button>
      </>} />
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-canvas lg:flex">{loading ? <Spinner label="Loading pages" /> : <DocTree docs={docs} did={did} actions={actions} />}</aside>
        {loading ? <div className="flex-1"><Spinner label="Loading pages" /></div>
          : error ? <div className="flex-1 p-6"><ErrorNote>Pages did not load. Check your connection, then reload.</ErrorNote></div>
          : !did ? <Recent docs={docs} onAdd={() => void add(null)} />
          : doc ? <DocEditor key={doc.id} doc={doc} docs={docs} fresh={fresh.has(doc.id)} actions={actions} />
          : <div className="flex-1 overflow-y-auto"><EmptyState icon={FileText} title="This page is gone" action={<Link href={href("docs")} className="font-medium text-brand-ink underline underline-offset-2">See recent pages</Link>}>Someone deleted it, or the link is wrong.</EmptyState></div>}
      </div>

      {dlg?.kind === "pages" && <Dialog title="Pages" onClose={() => setDlg(null)}><div className="-mx-5 -mb-4 flex max-h-[65vh] flex-col"><DocTree docs={docs} did={did} actions={actions} onOpen={() => setDlg(null)} /></div></Dialog>}
      {dlg?.kind === "rename" && <NameDialog title="Rename page" label="Page title" initial={dlg.doc.title} submitLabel="Rename" onClose={() => setDlg(null)} onSubmit={(title) => updateDocument(wid, dlg.doc.id, { title })} />}
      {dlg?.kind === "move" && <MoveDialog doc={dlg.doc} docs={docs} onClose={() => setDlg(null)} />}
      {dlg?.kind === "delete" && (
        <ConfirmDialog title={`Delete ${titleOf(dlg.doc)}?`} confirmLabel="Delete page" onClose={() => setDlg(null)} onConfirm={async () => {
          markDeleted(dlg.doc.id);
          if (dlg.doc.id === did) router.push(href("docs"));
          await deleteDocument(wid, dlg.doc);
        }}>
          This deletes the page and its text for everyone. It can’t be undone.{inside > 0 && ` ${inside === 1 ? "The page inside it moves" : `The ${inside} pages inside it move`} up one level.`}
        </ConfirmDialog>
      )}
    </>
  );
}

function MoveDialog({ doc, docs, onClose }: { doc: Doc; docs: Doc[]; onClose: () => void }) {
  const { wid } = useWorkspace();
  const off = withDescendants(docs, doc.id);
  const options = flatten(buildTree(docs)).filter((o) => !off.has(o.doc.id));
  const [parent, setParent] = useState(options.some((o) => o.doc.id === doc.parentId) ? doc.parentId! : "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const ok = await attempt(updateDocument(wid, doc.id, { parentId: parent || null }).then(() => true));
    setBusy(false);
    if (!ok) return;
    if (parent) setClosed([parent], false);
    onClose();
  };
  return (
    <Dialog title={`Move ${titleOf(doc)}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Put it inside" hint="Pages inside it move along with it.">
          {(p) => (
            <Select {...p} value={parent} onChange={(e) => setParent(e.target.value)}>
              <option value="">Top level</option>
              {options.map((o) => <option key={o.doc.id} value={o.doc.id}>{`${"\u00a0\u00a0\u00a0".repeat(o.depth)}${titleOf(o.doc)}`}</option>)}
            </Select>
          )}
        </Field>
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Move page</Button></div>
      </form>
    </Dialog>
  );
}

function Recent({ docs, onAdd }: { docs: Doc[]; onAdd: () => void }) {
  const { person, uid, spaces } = useWorkspace();
  const href = useHref();
  useMinute();
  if (!docs.length) return <div className="flex-1 overflow-y-auto"><EmptyState icon={FileText} title="No pages yet" action={<Button variant="primary" icon={Plus} onClick={onAdd}>Write the first page</Button>}>Keep briefs, meeting notes and how-tos here. Everyone in the workspace can read and edit them.</EmptyState></div>;
  const list = [...docs].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 15);
  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8">
        <h2 className="mb-2 font-display text-base font-semibold">Recently edited</h2>
        <ul className="divide-y divide-line border-y border-line">
          {list.map((d) => {
            const space = spaces.find((s) => s.id === d.spaceId);
            const text = plainText(d.content);
            return (
              <li key={d.id}>
                <Link href={href(`docs/${d.id}`)} className="flex items-start gap-3 px-1 py-3 hover:bg-sunken">
                  <FileText className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{titleOf(d)}</span>
                    {text && <span className="block truncate text-[13px] text-ink-2">{text.slice(0, 160)}</span>}
                    <span className="block text-xs text-ink-3">{d.updatedBy === uid ? "You" : person(d.updatedBy).name}, {ago(d.updatedAt)}{space && ` · ${space.name}`}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
