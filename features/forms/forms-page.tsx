"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ClipboardList, Plus, SearchX } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, EmptyState, ErrorNote, Field, Input, Select, Spinner } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { cn } from "@/lib/cn";
import { col } from "@/lib/data/core";
import { createForm } from "@/lib/data/forms";
import { useLiveQuery } from "@/lib/live";
import { useHref } from "@/lib/nav";
import type { Form } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { FormBuilder } from "./form-builder";
import { answersOf, LIMITS } from "./model";

/** Serves /forms and /forms/[id]. */
export function FormsPage() {
  const { id } = useParams<{ id?: string }>();
  const { wid, uid } = useWorkspace();
  const { data: forms, loading, error } = useLiveQuery<Form>(`forms/${wid}/${uid}`, () => col(wid, "forms"));
  const href = useHref();
  if (id) {
    const form = forms.find((f) => f.id === id);
    if (form) return <FormBuilder key={id} form={form} />;
    return (
      <>
        <PageHeader title={loading ? "Form" : "Form not found"} eyebrow={<Link href={href("forms")} className="hover:text-ink hover:underline">Forms</Link>} />
        {loading ? <Spinner label="Opening form" /> : error ? <LoadError /> : (
          <EmptyState icon={SearchX} title="This form is not here" action={<Link href={href("forms")} className="inline-flex h-9 items-center rounded-lg bg-brand px-3.5 text-sm font-medium text-on-brand hover:bg-brand-hover">See all forms</Link>}>It was deleted, or the link is wrong.</EmptyState>
        )}
      </>
    );
  }
  return <FormList forms={forms} loading={loading} failed={!!error} />;
}
const LoadError = () => <div className="p-6"><ErrorNote>Forms could not be loaded. Check your connection and reload the page.</ErrorNote></div>;

function FormList({ forms, loading, failed }: { forms: Form[]; loading: boolean; failed: boolean }) {
  const { lists, tasks, person } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const href = useHref();
  const add = <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>New form</Button>;
  const sorted = [...forms].sort((a, b) => Number(b.open) - Number(a.open) || b.createdAt - a.createdAt);
  return (
    <>
      <PageHeader title="Forms" actions={add} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? <Spinner /> : failed ? <LoadError /> : !forms.length ? (
          <EmptyState icon={ClipboardList} title="Collect requests with a form" action={add}>Share a link with clients or anyone else. They don’t need an account, and every answer becomes a task in the list you choose.</EmptyState>
        ) : (
          <div className="mx-auto max-w-4xl p-4 sm:p-6">
            <ul className="overflow-hidden rounded-xl border border-line bg-surface">
              {sorted.map((f) => {
                const list = lists.find((l) => l.id === f.listId);
                const count = answersOf(tasks, f.id).length;
                return (
                  <li key={f.id} className="border-b border-line last:border-0">
                    <Link href={href(`forms/${f.id}`)} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 -outline-offset-2 hover:bg-sunken">
                      <span className="min-w-0 flex-1 basis-60">
                        <span className="block truncate font-medium">{f.title}</span>
                        <span className={cn("block truncate text-[13px] text-ink-3", !list && "text-danger")}>{list ? `Answers go to ${list.name}` : "Its list was deleted. Choose another one."}<span className="text-ink-3"> · made by {person(f.createdBy).name}</span></span>
                      </span>
                      <span className="text-[13px] text-ink-2 tabular-nums">{count === 1 ? "1 answer" : `${count} answers`}</span>
                      <OpenBadge open={f.open && !!list} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      {creating && <NewFormDialog onClose={() => setCreating(false)} />}
    </>
  );
}
export const OpenBadge = ({ open }: { open: boolean }) => (
  <span className={cn("inline-flex w-18 items-center gap-1.5 text-[13px]", open ? "font-medium text-ink" : "text-ink-3")}><span aria-hidden className={cn("size-2 rounded-full", open ? "bg-sun ring-1 ring-ink/30" : "border border-ink-3")} />{open ? "Open" : "Closed"}</span>
);

/** Lists grouped by space. `gone` keeps a deleted list visible as the current choice. */
export function ListOptions({ gone }: { gone?: string }) {
  const { spaces, lists } = useWorkspace();
  return (
    <>
      {gone !== undefined && <option value={gone}>{gone ? "Deleted list" : "Choose a list"}</option>}
      {spaces.map((s) => <optgroup key={s.id} label={s.name}>{lists.filter((l) => l.spaceId === s.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}
    </>
  );
}
function NewFormDialog({ onClose }: { onClose: () => void }) {
  const { wid, lists } = useWorkspace();
  const router = useRouter();
  const href = useHref();
  const [title, setTitle] = useState("");
  const [listId, setList] = useState(lists[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const list = lists.find((l) => l.id === listId);
  if (!lists.length) return <Dialog title="New form" onClose={onClose}><EmptyState title="Create a list first">Answers become tasks, and tasks live in lists. Add a space or list from the sidebar, then come back.</EmptyState></Dialog>;
  const save = async () => {
    if (!title.trim() || !list) return;
    setBusy(true);
    try {
      const id = await createForm(wid, { title, listId, spaceId: list.spaceId });
      onClose();
      router.push(href(`forms/${id}`));
    } catch (e) { console.error(e); setFailed(true); setBusy(false); }
  };
  return (
    <Dialog title="New form" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {failed && <ErrorNote>The form was not saved. Check your connection and try again.</ErrorNote>}
        <Field label="Title" hint="People see this at the top of the form.">{(p) => <Input {...p} data-autofocus maxLength={LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Website request" />}</Field>
        <Field label="Answers become tasks in">{(p) => <Select {...p} value={listId} onChange={(e) => setList(e.target.value)}><ListOptions /></Select>}</Field>
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={!title.trim()}>Create form</Button></div>
      </form>
    </Dialog>
  );
}
