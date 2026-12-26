"use client";
import { useRef, useState, type ReactNode } from "react";
import { Button, ErrorNote, Input, Select, Textarea } from "@/components/ui/controls";
import { Markdown } from "@/components/ui/markdown";
import { cn } from "@/lib/cn";
import { checkAnswers, LIMITS, type Answer, type Answers, type PublicForm } from "./model";

type Question = PublicForm["questions"][number];

/** The form as visitors see it. Without `onSend` it is a preview: people can try the fields, but nothing leaves the page. */
export function FormView({ form, onSend, children }: { form: PublicForm; /** Resolves to a problem to show, or null once sent. */ onSend?: (answers: Answers, extra: string) => Promise<string | null>; children?: ReactNode }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLFormElement>(null);
  const extra = useRef<HTMLInputElement>(null);
  const set = (id: string, v: Answer) => {
    setAnswers((a) => ({ ...a, [id]: v }));
    setErrors((e) => (e[id] ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== id)) : e));
  };
  const send = async () => {
    const found = checkAnswers(form.questions, answers);
    setErrors(found);
    setProblem(null);
    const first = form.questions.find((q) => found[q.id]);
    if (first) return box.current?.querySelector<HTMLElement>(`[name="${CSS.escape(first.id)}"]`)?.focus();
    if (!onSend) return;
    setBusy(true);
    setProblem(await onSend(answers, extra.current?.value ?? ""));
    setBusy(false);
  };
  const Title = onSend ? "h1" : "h2";
  return (
    <form ref={box} noValidate className="space-y-5" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <div>
        <Title className="font-display text-2xl leading-tight font-semibold wrap-anywhere">{form.title.trim() || "Untitled form"}</Title>
        {form.description.trim() && <Markdown text={form.description} className="mt-2 text-ink-2" />}
      </div>
      {form.questions.map((q) => <QuestionField key={`${q.id}-${q.type}`} q={q} value={answers[q.id]} error={errors[q.id]} onChange={(v) => set(q.id, v)} />)}
      {onSend && (
        <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>Leave this empty<input ref={extra} type="text" name="gm-extra" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
        </div>
      )}
      {problem && <ErrorNote>{problem}</ErrorNote>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" busy={busy} className="h-10 px-5">Send answers</Button>
        {children}
      </div>
    </form>
  );
}

const OPTION = "flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-sunken has-focus-visible:outline-2 has-focus-visible:outline-brand";
const TICK = "mt-0.5 size-4 shrink-0 accent-brand outline-none";

function QuestionField({ q, value, error, onChange }: { q: Question; value: Answer | undefined; error?: string; onChange: (v: Answer) => void }) {
  const id = `q-${q.id}`;
  const label = <>{q.label.trim() || "Untitled question"}{!q.required && <span className="font-normal text-ink-3"> (optional)</span>}</>;
  const help = q.help.trim() && <p id={`${id}-help`} className="text-[13px] whitespace-pre-line text-ink-3">{q.help}</p>;
  const note = error && <p id={`${id}-error`} className="text-[13px] font-medium text-danger">{error}</p>;
  const wired = { name: q.id, "aria-invalid": !!error || undefined, "aria-required": q.required || undefined, "aria-describedby": [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined };
  const text = typeof value === "string" ? value : "";
  const picked = Array.isArray(value) ? value : [];

  if (q.type === "checkbox") return (
    <div className="space-y-1">
      <label className={cn(OPTION, "-mx-2 font-medium")}><input {...wired} type="checkbox" className={TICK} checked={value === true} onChange={(e) => onChange(e.target.checked)} /><span className="min-w-0 wrap-anywhere">{label}</span></label>
      {help}{note}
    </div>
  );
  if (q.type === "multi" || (q.type === "select" && q.options.length <= 6)) return (
    <fieldset className="min-w-0 space-y-1.5" aria-describedby={wired["aria-describedby"]}>
      <legend className="text-sm font-medium wrap-anywhere">{label}</legend>
      {help}
      <div className="-mx-2">
        {q.options.map((o) => (
          <label key={o} className={OPTION}>
            <input name={q.id} type={q.type === "multi" ? "checkbox" : "radio"} aria-invalid={wired["aria-invalid"]} className={TICK} checked={q.type === "multi" ? picked.includes(o) : text === o}
              onChange={() => onChange(q.type === "select" ? o : q.options.filter((x) => (x === o ? !picked.includes(o) : picked.includes(x))))} />
            <span className="min-w-0 wrap-anywhere">{o}</span>
          </label>
        ))}
        {!q.options.length && <p className="px-2 text-[13px] text-ink-3">The choices will show here.</p>}
      </div>
      {q.type === "select" && !q.required && text && <button type="button" className="text-[13px] text-ink-2 underline underline-offset-2" onClick={() => onChange("")}>Clear answer</button>}
      {note}
    </fieldset>
  );
  const common = { ...wired, id, value: text, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium wrap-anywhere">{label}</label>
      {help}
      {q.type === "long" ? <Textarea {...common} rows={4} maxLength={LIMITS.long} />
        : q.type === "select" ? <Select {...common}><option value="">Pick one</option>{q.options.map((o) => <option key={o} value={o}>{o}</option>)}</Select>
        : q.type === "date" ? <Input {...common} type="date" className="max-w-48" />
        : q.type === "number" ? <Input {...common} inputMode="decimal" maxLength={40} className="max-w-48" />
        : <Input {...common} type={q.type === "email" ? "email" : "text"} inputMode={q.type === "email" ? "email" : undefined} autoComplete={q.type === "email" ? "email" : undefined} maxLength={q.type === "email" ? 254 : LIMITS.short} />}
      {note}
    </div>
  );
}
