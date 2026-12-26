import type { Form, FormQuestion, Priority, Task } from "@/lib/types";

/** Shared by the builder, the public page and the server. Keep it free of Firebase. */
export type QuestionType = FormQuestion["type"];
export type MapTo = FormQuestion["mapTo"];
export type Answer = string | string[] | boolean;
export type Answers = Record<string, Answer>;
/** All a visitor ever receives: no list, no people, no ids besides the questions' own. */
export interface PublicForm {
  title: string;
  description: string;
  questions: Pick<FormQuestion, "id" | "label" | "help" | "type" | "required" | "options">[];
}

export const LIMITS = { title: 120, description: 3000, thanks: 1000, questions: 40, label: 200, help: 500, options: 50, option: 100, short: 300, long: 5000, total: 40_000 };
export const TYPES: { id: QuestionType; label: string }[] = [
  { id: "short", label: "Short text" }, { id: "long", label: "Long text" }, { id: "email", label: "Email address" }, { id: "number", label: "Number" },
  { id: "date", label: "Date" }, { id: "select", label: "Pick one" }, { id: "multi", label: "Pick several" }, { id: "checkbox", label: "Tick box" },
];
export const typeLabel = (t: QuestionType) => TYPES.find((x) => x.id === t)?.label ?? t;
export const DESTINATIONS: { id: MapTo; label: string }[] = [
  { id: "title", label: "Task title" }, { id: "body", label: "Task description" }, { id: "dueDate", label: "Due date" }, { id: "priority", label: "Priority" },
];
const FITS: Record<QuestionType, MapTo[]> = {
  short: ["title", "body"], long: ["body"], email: ["title", "body"], number: ["body"], date: ["dueDate", "body"], select: ["title", "priority", "body"], multi: ["body"], checkbox: ["body"],
};
export const destinationsFor = (t: QuestionType) => FITS[t] ?? ["body"];
export const hasOptions = (t: QuestionType) => t === "select" || t === "multi";
export const PRIORITY_OPTIONS = ["Urgent", "High", "Normal", "Low"];
export const priorityFrom = (s: string) => (PRIORITY_OPTIONS.includes(s) ? (s.toLowerCase() as Priority) : null);

export const formTag = (id: string) => `form:${id.slice(0, 6)}`;
export const answersOf = (tasks: Task[], formId: string) => tasks.filter((t) => t.tags.includes(formTag(formId))).sort((a, b) => b.createdAt - a.createdAt);
export const publicPath = (wid: string, fid: string) => `/f/${wid}/${fid}`;

export const isEmpty = (v: Answer | undefined) => v === undefined || v === false || (typeof v === "string" ? !v.trim() : Array.isArray(v) && !v.length);
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Quick check in the browser. The server checks everything again. */
export function checkAnswers(questions: PublicForm["questions"], answers: Answers): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const q of questions) {
    const v = answers[q.id];
    if (isEmpty(v)) { if (q.required) errors[q.id] = q.type === "checkbox" ? "Tick this box to continue." : hasOptions(q.type) ? "Pick an answer." : "Answer this question."; } 
    else if (q.type === "email" && !EMAIL.test(String(v).trim())) errors[q.id] = "Type a full email address, such as name@example.com.";
    else if (q.type === "number" && !Number.isFinite(Number(v))) errors[q.id] = "Type a number.";
  }
  return errors;
}

export type FormInput = Pick<Form, "title" | "description" | "thanks" | "listId" | "spaceId" | "questions" | "assigneeIds">;
export const cleanInput = (f: FormInput): FormInput => ({
  title: f.title.trim(), description: f.description.trim(), thanks: f.thanks.trim(), listId: f.listId, spaceId: f.spaceId, assigneeIds: f.assigneeIds,
  questions: f.questions.map((q) => ({ ...q, label: q.label.trim(), help: q.help.trim(), options: hasOptions(q.type) ? [...new Set(q.options.map((o) => o.trim()).filter(Boolean))] : [] })),
});
/** Problems that stop a form from being saved, by question id or by "title", "list" and "questions". */
export function checkForm(f: FormInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.title.trim()) e.title = "Give the form a title.";
  if (!f.listId) e.list = "Pick the list that receives the answers.";
  if (!f.questions.length) e.questions = "Add at least one question.";
  for (const q of cleanInput(f).questions) {
    if (!q.label) e[q.id] = "Write the question.";
    else if (hasOptions(q.type) && !q.options.length) e[q.id] = "Add at least one choice.";
    else if (q.options.length > LIMITS.options) e[q.id] = `Keep it to ${LIMITS.options} choices.`;
    else if (q.options.some((o) => o.length > LIMITS.option)) e[q.id] = `Keep every choice under ${LIMITS.option} characters.`;
  }
  return e;
}
/** A changed type can rule out where the answer went and which choices it had. */
export function changeQuestion(q: FormQuestion, patch: Partial<FormQuestion>): FormQuestion {
  const next = { ...q, ...patch };
  if (!destinationsFor(next.type).includes(next.mapTo)) next.mapTo = "body";
  if (next.mapTo === "priority") next.options = PRIORITY_OPTIONS;
  else if (q.mapTo === "priority" && hasOptions(next.type) && !patch.options) next.options = [];
  return next;
}
