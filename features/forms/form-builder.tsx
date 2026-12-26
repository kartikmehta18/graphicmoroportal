"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Copy, ExternalLink, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { PeoplePicker, StatusDot } from "@/components/pickers";
import { PageHeader } from "@/components/shell/page-header";
import { AvatarStack } from "@/components/ui/avatar";
import { Button, EmptyState, ErrorNote, Field, IconButton, Input, Select, Switch, Tabs, Textarea } from "@/components/ui/controls";
import { ConfirmDialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { attempt, toast } from "@/components/ui/toast";
import { announce, INSTRUCTIONS, useDragSensors } from "@/features/tasks/views/dnd";
import { cn } from "@/lib/cn";
import { shortId } from "@/lib/data/core";
import { deleteForm, saveForm, setFormOpen } from "@/lib/data/forms";
import { dateTimeLabel } from "@/lib/dates";
import { openTask, useHref } from "@/lib/nav";
import type { Form, FormQuestion } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { FormView } from "./form-view";
import { ListOptions } from "./forms-page";
import { answersOf, changeQuestion, checkForm, cleanInput, formTag, LIMITS, publicPath, type FormInput } from "./model";
import { QuestionRow } from "./question-row";

const toInput = (f: Form): FormInput => ({ title: f.title, description: f.description ?? "", thanks: f.thanks ?? "", listId: f.listId, spaceId: f.spaceId, questions: f.questions ?? [], assigneeIds: f.assigneeIds ?? [] });
const same = (a: FormInput, b: FormInput) => JSON.stringify(a) === JSON.stringify(b);
type Tab = "edit" | "preview" | "answers";

export function FormBuilder({ form }: { form: Form }) {
  const { wid, uid, isAdmin, lists, tasks, person } = useWorkspace();
  const router = useRouter();
  const href = useHref();
  const saved = toInput(form);
  // While nothing is changed here, saves by a teammate show up; a draft of your own stays until you save or discard it.
  const [draft, setDraft] = useState<FormInput | null>(null);
  const [tab, setTab] = useState<Tab>("edit");
  const [openId, setOpenId] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const v = draft ?? saved;
  const dirty = !!draft && !same(cleanInput(draft), saved);
  const canEdit = isAdmin || form.createdBy === uid;
  const list = lists.find((l) => l.id === v.listId);
  const savedList = lists.some((l) => l.id === form.listId);
  const problems: Record<string, string> = { ...checkForm(v), ...(!list ? { list: "The list was deleted. Pick another one." } : {}) };
  const errors = tried ? problems : {};
  const answers = answersOf(tasks, form.id);
  const live = form.open && savedList;
  const set = (patch: Partial<FormInput>) => setDraft((d) => ({ ...(d ?? saved), ...patch }));

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = async () => {
    setTried(true);
    const first = Object.keys(problems)[0];
    if (first) {
      setTab("edit");
      if (v.questions.some((q) => q.id === first)) setOpenId(first);
      toast(problems[first], { tone: "error" });
      return;
    }
    setBusy(true);
    const ok = await attempt(saveForm(wid, form.id, v).then(() => true), "The form was not saved. Check your connection and try again.");
    setBusy(false);
    if (!ok) return;
    setDraft(null);
    setTried(false);
    toast(form.open ? "Form saved. The link shows the new version." : "Form saved");
  };
  const toggleOpen = async (open: boolean) => {
    if (open && !savedList) return toast("The list was deleted. Pick another one and save first.", { tone: "error" });
    if (await attempt(setFormOpen(wid, form.id, open).then(() => true))) toast(open ? (dirty ? "Form is open with the last saved version" : "Form is open. Anyone with the link can answer.") : "Form is closed. The link shows that it takes no answers.");
  };
  const copyLink = () => navigator.clipboard.writeText(window.location.origin + publicPath(wid, form.id)).then(
    () => toast(live ? "Link copied" : "Link copied. Open the form before you share it."), () => toast("The browser blocked copying. Open the public page and copy its address.", { tone: "error" }));

  const preview = <FormView form={cleanInput(v)}><span className="text-[13px] text-ink-3">Preview. Nothing is sent.</span></FormView>;
  return (
    <>
      <PageHeader title={form.title} eyebrow={<Link href={href("forms")} className="hover:text-ink hover:underline">Forms</Link>} actions={<>
        {dirty && <Button variant="ghost" className="max-sm:hidden" onClick={() => { setDraft(null); setTried(false); }}>Discard changes</Button>}
        {canEdit && <Button variant="primary" busy={busy} disabled={!dirty} onClick={save}>{dirty ? "Save form" : "Saved"}</Button>}
        <Menu label="Form options" align="end" trigger={(p) => <IconButton icon={MoreHorizontal} label="Form options" {...p} />}>
          <MenuItem icon={Copy} onSelect={copyLink}>Copy link</MenuItem>
          <MenuItem icon={ExternalLink} onSelect={() => window.open(publicPath(wid, form.id), "_blank", "noopener")}>Open public page</MenuItem>
          {dirty && <MenuItem onSelect={() => { setDraft(null); setTried(false); }}>Discard changes</MenuItem>}
          {canEdit && <><MenuSeparator /><MenuItem icon={Trash2} danger onSelect={() => setDeleting(true)}>Delete form</MenuItem></>}
        </Menu>
      </>}>
        <Tabs<Tab> label="Form" value={tab} onChange={setTab} items={[{ id: "edit", label: "Edit" }, { id: "preview", label: "Preview" }, { id: "answers", label: answers.length ? `Answers (${answers.length})` : "Answers" }]} />
        <div className="ml-auto flex items-center gap-2">
          <Switch checked={live} disabled={!canEdit} label="Accept answers" onChange={toggleOpen} />
          <span className={cn("text-[13px]", live ? "font-medium" : "text-ink-3")}>{live ? "Open" : "Closed"}</span>
        </div>
        <Button size="sm" icon={Copy} className="max-sm:hidden" onClick={copyLink}>Copy link</Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "answers" && <AnswerList form={form} listGone={!savedList} />}
        {tab === "preview" && <div className="p-4 sm:p-8"><PreviewPanel>{preview}</PreviewPanel></div>}
        {tab === "edit" && (
          <div className="mx-auto grid grid-cols-1 max-w-6xl items-start gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
            <div className="min-w-0 space-y-6">
              {!canEdit && <p className="rounded-lg bg-sun-soft px-3 py-2 text-[13px] text-sun-ink">Only {person(form.createdBy).name} and admins can change this form.</p>}
              <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
                <section aria-label="Heading" className="space-y-4">
                  <Field label="Title" error={errors.title}>{(p) => <Input {...p} maxLength={LIMITS.title} value={v.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
                  <Field label="Introduction (optional)" hint="Shown under the title. Markdown works here.">{(p) => <Textarea {...p} rows={2} maxLength={LIMITS.description} value={v.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
                </section>
                <Questions value={v.questions} errors={errors} openId={openId} onOpen={setOpenId} onChange={(questions) => set({ questions })} disabled={!canEdit} />
                <section aria-label="What happens with an answer" className="space-y-4 border-t border-line pt-5">
                  <h2 className="text-[15px] font-semibold">What happens with an answer</h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="It becomes a task in" error={errors.list ?? (list ? null : problems.list)}>
                      {(p) => <Select {...p} value={v.listId} onChange={(e) => { const l = lists.find((x) => x.id === e.target.value); if (l) set({ listId: l.id, spaceId: l.spaceId }); }}><ListOptions gone={list ? undefined : v.listId} /></Select>}
                    </Field>
                    <div className="space-y-1.5">
                      <span className="block text-[13px] font-medium text-ink-2">Assigned to</span>
                      <PeoplePicker value={v.assigneeIds} onToggle={(id) => set({ assigneeIds: v.assigneeIds.includes(id) ? v.assigneeIds.filter((x) => x !== id) : [...v.assigneeIds, id] })}>
                        {v.assigneeIds.length ? <><AvatarStack people={v.assigneeIds.map(person)} /><span className="truncate">{v.assigneeIds.length === 1 ? person(v.assigneeIds[0]).name : `${v.assigneeIds.length} people`}</span></> : <span className="text-ink-3">Nobody yet. Choose people</span>}
                      </PeoplePicker>
                      <p className="text-xs text-ink-3">They get an inbox notice for every answer.</p>
                    </div>
                  </div>
                  <Field label="Thank-you text" hint="Shown after someone sends their answers.">{(p) => <Textarea {...p} rows={2} maxLength={LIMITS.thanks} value={v.thanks} onChange={(e) => set({ thanks: e.target.value })} />}</Field>
                  <p className="text-[13px] text-ink-2">Every task gets the tag <Tag id={form.id} />, so you can filter the list by it. The Answers tab uses the same tag. Automations for new tasks don’t run on form answers.</p>
                </section>
              </fieldset>
            </div>
            <aside aria-label="Live preview" className="sticky top-6 max-xl:hidden"><h2 className="mb-2 text-[13px] font-medium text-ink-3">Live preview</h2><PreviewPanel>{preview}</PreviewPanel></aside>
          </div>
        )}
      </div>
      {deleting && (
        <ConfirmDialog title="Delete this form?" confirmLabel="Delete form" onClose={() => setDeleting(false)} onConfirm={async () => { await deleteForm(wid, form.id); router.push(href("forms")); toast("Form deleted"); }}>
          “{form.title}” and its link stop working for everyone. {answers.length ? `The ${answers.length === 1 ? "task" : `${answers.length} tasks`} made from its answers will stay.` : "It has no answers yet."}
        </ConfirmDialog>
      )}
    </>
  );
}
const PreviewPanel = ({ children }: { children: ReactNode }) => <div className="mx-auto max-w-xl rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6 xl:max-h-[calc(100dvh-12rem)] xl:overflow-y-auto">{children}</div>;
const Tag = ({ id }: { id: string }) => <span className="rounded bg-sunken px-1.5 py-0.5 text-xs font-medium text-ink-2">{formTag(id)}</span>;

function Questions({ value, errors, openId, onOpen, onChange, disabled }: { value: FormQuestion[]; errors: Record<string, string>; openId: string | null; onOpen: (id: string | null) => void; onChange: (q: FormQuestion[]) => void; disabled: boolean }) {
  const sensors = useDragSensors();
  const add = useRef<HTMLButtonElement>(null);
  const nameOf = (id: string) => value.find((q) => q.id === id)?.label.trim() || "new question";
  const onDragEnd = ({ active, over }: DragEndEvent) => { if (over && over.id !== active.id) onChange(arrayMove(value, value.findIndex((q) => q.id === active.id), value.findIndex((q) => q.id === over.id))); };
  const create = () => {
    const q: FormQuestion = { id: shortId(), label: "", help: "", type: "short", required: false, options: [], mapTo: "body" };
    onChange([...value, q]);
    onOpen(q.id);
  };
  const remove = (q: FormQuestion) => {
    const at = value.indexOf(q);
    onChange(value.filter((x) => x.id !== q.id));
    add.current?.focus();
    // Put it back into whatever the list is by then.
    toast(`Removed “${q.label.trim() || "new question"}”`, { action: { label: "Undo", run: () => restore.current?.(q, at) } });
  };
  const restore = useRef<((q: FormQuestion, at: number) => void) | null>(null);
  useEffect(() => { restore.current = (q, at) => { if (!value.some((x) => x.id === q.id)) onChange([...value.slice(0, at), q, ...value.slice(at)]); }; });
  const full = value.length >= LIMITS.questions;
  return (
    <section aria-label="Questions" className="space-y-3 border-t border-line pt-5">
      <h2 className="text-[15px] font-semibold">Questions</h2>
      {errors.questions && <ErrorNote>{errors.questions}</ErrorNote>}
      {value.length > 0 && (
        <DndContext id="form-questions" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ announcements: announce(nameOf, nameOf), screenReaderInstructions: INSTRUCTIONS }}>
          <SortableContext items={value.map((q) => q.id)} strategy={verticalListSortingStrategy} disabled={disabled}>
            <ol className="overflow-hidden rounded-xl border border-line bg-surface">
              {value.map((q) => (
                <QuestionRow key={q.id} q={q} all={value} error={errors[q.id]} open={openId === q.id} onToggle={() => onOpen(openId === q.id ? null : q.id)}
                  onChange={(patch) => onChange(value.map((x) => (x.id === q.id ? changeQuestion(q, patch) : x)))} onRemove={() => remove(q)} />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
      <Button ref={add} size="sm" icon={Plus} disabled={full} onClick={create}>Add question</Button>
      {full && <p className="text-xs text-ink-3">A form can have {LIMITS.questions} questions.</p>}
      {value.length > 0 && !value.some((q) => q.mapTo === "title") && <p className="text-[13px] text-ink-3">No question fills the task title, so every task will be named after the form.</p>}
    </section>
  );
}

const PAGE = 50;
function AnswerList({ form, listGone }: { form: Form; listGone: boolean }) {
  const { tasks, statusOf, lists } = useWorkspace();
  const href = useHref();
  const [shown, setShown] = useState(PAGE);
  const answers = answersOf(tasks, form.id);
  if (!answers.length) return <EmptyState title="No answers yet">{listGone ? "The list for this form was deleted. Pick another one under Edit." : form.open ? "Copy the link and share it. Each answer shows up here as a task." : "Open the form, copy the link and share it. Each answer shows up here as a task."}</EmptyState>;
  return (
    <div className="mx-auto max-w-4xl space-y-3 p-4 sm:p-6">
      <p className="text-[13px] text-ink-2">These are the tasks tagged <Tag id={form.id} />, newest first. Removing the tag from a task takes it off this page.{!listGone && <> <Link href={href(`l/${form.listId}`)} className="font-medium text-brand-ink underline underline-offset-2">Open the list</Link></>}</p>
      <ul className="overflow-hidden rounded-xl border border-line bg-surface">
        {answers.slice(0, shown).map((t) => {
          const status = statusOf(t);
          return (
            <li key={t.id} className="border-b border-line last:border-0">
              <button type="button" onClick={() => openTask(t.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left -outline-offset-2 hover:bg-sunken">
                <StatusDot status={status} /><span className="sr-only">{status.name}</span>
                <span className="min-w-0 flex-1"><span className="block truncate">{t.title}</span>{t.listId !== form.listId && <span className="block truncate text-xs text-ink-3">Moved to {lists.find((l) => l.id === t.listId)?.name ?? "another list"}</span>}</span>
                <span className="shrink-0 text-[13px] text-ink-3">{dateTimeLabel(t.createdAt)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {answers.length > shown && <Button onClick={() => setShown(shown + PAGE)}>Show more</Button>}
    </div>
  );
}
