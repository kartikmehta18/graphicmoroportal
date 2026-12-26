import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { EMAIL, formTag, isEmpty, LIMITS, priorityFrom, type Answer, type Answers, type PublicForm } from "@/features/forms/model";
import type { FormQuestion, Space, Workspace } from "../types";
import { adminDb } from "./admin";
import { ApiError } from "./errors";
import { limit } from "./limits";
import { oneLine } from "./templates";

/** Unknown, closed and deleted forms, and forms whose list is gone, all get this one answer. */
const closed = () => new ApiError(404, "This form is closed.");
const Id = z.string().regex(/^[\w-]{1,128}$/);
const MINUTE = 60_000;

const text = (max: number) => z.string().max(max);
const Question = z.object({
  id: Id, label: text(LIMITS.label), help: text(LIMITS.help).catch(""), required: z.boolean().catch(false),
  type: z.enum(["short", "long", "email", "number", "date", "select", "multi", "checkbox"]),
  options: z.array(text(LIMITS.option)).max(LIMITS.options).catch([]), mapTo: z.enum(["title", "body", "dueDate", "priority"]).catch("body"),
});
/** Browsers write forms straight to the database, so a stored form is checked before strangers see it. */
const StoredForm = z.object({
  title: z.string().min(1).max(LIMITS.title), description: text(LIMITS.description).catch(""), thanks: text(LIMITS.thanks).catch(""),
  listId: Id, questions: z.array(Question).min(1).max(LIMITS.questions), assigneeIds: z.array(z.string()).max(100).catch([]), open: z.literal(true), createdBy: Id,
});

async function load(wid: string, fid: string) {
  if (!Id.safeParse(wid).success || !Id.safeParse(fid).success) throw closed();
  const db = adminDb();
  const ws = db.doc(`workspaces/${wid}`);
  const [wsSnap, formSnap] = await db.getAll(ws, ws.collection("forms").doc(fid));
  const form = StoredForm.safeParse(formSnap.data());
  if (!wsSnap.exists || !form.success) throw closed();
  const list = await ws.collection("lists").doc(form.data.listId).get();
  const spaceId = list.data()?.spaceId as string | undefined;
  const space = spaceId ? ((await ws.collection("spaces").doc(spaceId).get()).data() as Space | undefined) : undefined;
  if (!spaceId || !space?.statuses?.length) throw closed();
  return { ws, workspace: wsSnap.data() as Workspace, form: form.data, spaceId, space };
}

export async function readForm(wid: string, fid: string): Promise<PublicForm> {
  const { form } = await load(wid, fid);
  return {
    title: form.title, description: form.description,
    questions: form.questions.map(({ id, label, help, type, required, options }) => ({ id, label, help, type, required, options })),
  };
}

const optional = <T extends z.ZodType>(s: T) => z.preprocess((v) => (isEmpty(v as Answer) ? undefined : v), s.optional());
function answerSchema(q: z.infer<typeof Question>) {
  const line = z.string().trim();
  const known = (v: string) => q.options.includes(v);
  const base: z.ZodType = {
    short: () => line.max(LIMITS.short, `Keep it under ${LIMITS.short} characters.`),
    long: () => line.max(LIMITS.long, `Keep it under ${LIMITS.long} characters.`),
    email: () => line.max(254).regex(EMAIL, "Type a full email address."),
    number: () => line.max(40).refine((v) => Number.isFinite(Number(v)), "Type a number."),
    date: () => z.iso.date("Pick a real date.").refine((d) => d >= "1900-01-01" && d <= "2199-12-31", "Pick a real date."),
    select: () => z.string().refine(known, "Pick one of the choices."),
    multi: () => z.array(z.string()).max(LIMITS.options).refine((v) => v.every(known) && new Set(v).size === v.length, "Pick from the choices."),
    checkbox: () => z.boolean(),
  }[q.type]();
  return q.required ? z.any().refine((v) => !isEmpty(v as Answer), "This needs an answer.").pipe(base) : optional(base);
}
export function parseAnswers(questions: z.infer<typeof Question>[], raw: unknown): Answers {
  const parsed = z.strictObject(Object.fromEntries(questions.map((q) => [q.id, answerSchema(q)]))).safeParse(raw);
  if (parsed.success) return Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined)) as Answers;
  const issue = parsed.error.issues[0];
  const q = questions.find((x) => x.id === issue.path[0]);
  if (!q) throw new ApiError(400, "This form changed while you were filling it in. Reload the page and try again.");
  throw new ApiError(422, `“${oneLine(q.label, 80)}”: ${/^(Invalid|Too|Unrec)/.test(issue.message) ? "Check this answer." : issue.message}`);
}

const visible = (s: string) => s.replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[^\P{Cc}\n\t]|[\u202a-\u202e\u2066-\u2069]/gu, "");
/** Whitespace to our Markdown renderer, invisible on screen: it keeps two characters from forming a marker. */
const GAP = "\uFEFF";
/**
 * Text from a stranger, made safe for a task description. Mentions, hidden link targets and formatting stay plain text.
 * Web addresses are left whole: they show exactly where they lead. Direction overrides, which can disguise one, are removed.
 */
export const plain = (s: string) => visible(s)
  .split(/(https?:\/\/[^\s<>"\]]+)/)
  .map((part, i) => (i % 2 ? part : part.replace(/\*|~(?=~)|@(?=\[)|\](?=\()/g, `$&${GAP}`))).join("");
/** Every line is quoted, so an answer can't start a heading, a list or a fake question. */
const quoted = (s: string) => plain(s).split("\n").map((l) => `> ${l}`).join("\n");

const say = (q: Pick<FormQuestion, "type">, v: Answer | undefined) =>
  q.type === "checkbox" ? (v ? "Yes" : "No") : Array.isArray(v) ? v.join("\n") : String(v ?? "");

export function taskFrom(form: Pick<z.infer<typeof StoredForm>, "title" | "questions">, answers: Answers) {
  const out = { title: "", dueDate: null as string | null, priority: null as ReturnType<typeof priorityFrom> };
  const body = [`Sent through the public form “${plain(oneLine(form.title))}”.`];
  for (const q of form.questions) {
    const v = answers[q.id];
    if (v === undefined && q.type !== "checkbox") continue;
    if (q.mapTo === "title" && !out.title && typeof v === "string" && oneLine(visible(v))) {
      out.title = oneLine(visible(v), LIMITS.short);
      continue;
    }
    if (q.mapTo === "dueDate" && q.type === "date" && !out.dueDate) { out.dueDate = v as string; continue; }
    const p = q.mapTo === "priority" && !out.priority && typeof v === "string" ? priorityFrom(v) : null;
    if (p) { out.priority = p; continue; }
    body.push(`**${plain(oneLine(q.label, LIMITS.label)).replaceAll("*", "")}**\n${quoted(say(q, v))}`);
  }
  return { ...out, title: out.title || oneLine(form.title, LIMITS.short), description: body.join("\n\n") };
}

/** One-way and keyed, so an address can't be worked back from the stored counter. IPv6 is counted per network. */
export function addressKey(req: Request) {
  // The last hop is the one our own proxy added; anything before it can be made up by the sender.
  const ip = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  const net = ip.includes(":") && !ip.includes(".") ? ip.split(":").slice(0, 4).join(":") : ip;
  const secret = process.env.FIREBASE_SERVICE_ACCOUNT || process.env.CRON_SECRET || "local";
  return createHash("sha256").update(`${secret}|${net}`).digest("hex").slice(0, 32);
}

const Body = z.strictObject({
  /** Made by the page once per filled-in form, so a repeated request adds one task. */
  key: z.string().regex(/^[\w-]{8,64}$/),
  /** Hidden from people. Programs that fill in everything give themselves away here. */
  extra: z.string().max(1000).optional(),
  answers: z.record(z.string().max(128), z.unknown()),
});
async function readSubmission(req: Request) {
  const tooLong = () => new ApiError(413, "Your answers are too long to send. Shorten them and try again.");
  if (Number(req.headers.get("content-length")) > LIMITS.total * 4) throw tooLong();
  const raw = await req.text();
  if (raw.length > LIMITS.total * 1.5) throw tooLong();
  let json: unknown = null;
  try { json = JSON.parse(raw); } catch { /* reported below */ }
  const body = Body.safeParse(json);
  if (!body.success) throw new ApiError(400, "The form was not sent correctly. Reload the page and try again.");
  return body.data;
}

export async function submitForm(wid: string, fid: string, req: Request): Promise<{ ok: true; thanks: string }> {
  await limit(`form-address:${addressKey(req)}`, 20, 10 * MINUTE, "You have sent a lot of answers in a short time. Wait a few minutes and try again.");
  const { key, extra, answers: raw } = await readSubmission(req);
  const { ws, form, workspace } = await load(wid, fid);
  if (extra) return { ok: true, thanks: form.thanks };
  const task = taskFrom(form, parseAnswers(form.questions, raw));
  if (task.description.length > LIMITS.total * 3) throw new ApiError(413, "Your answers are too long to send. Shorten them and try again.");
  await limit(`form:${wid}/${fid}`, 200, 60 * MINUTE, "This form is getting a lot of answers right now. Try again in an hour.");

  const ref = ws.collection("tasks").doc(`form_${createHash("sha256").update(`${fid}|${key}`).digest("hex").slice(0, 24)}`);
  await adminDb().runTransaction(async (tx) => {
    // Read again here: the form can be closed, or its list deleted, while someone is typing.
    const [now, list, sent] = await tx.getAll(ws.collection("forms").doc(fid), ws.collection("lists").doc(form.listId), ref);
    if (sent.exists) return;
    const spaceId = list.data()?.spaceId as string | undefined;
    const space = spaceId ? ((await tx.get(ws.collection("spaces").doc(spaceId))).data() as Space | undefined) : undefined;
    if (!now.data()?.open || !space?.statuses?.length) throw closed();
    const status = space.statuses.find((s) => s.kind === "open") ?? space.statuses[0];
    const assigneeIds = [...new Set(form.assigneeIds)].filter((id) => workspace.memberIds.includes(id));
    const at = FieldValue.serverTimestamp();
    tx.create(ref, {
      listId: form.listId, spaceId, parentId: null, title: task.title, description: task.description, statusId: status.id, priority: task.priority, assigneeIds,
      tags: [formTag(fid)], startDate: null, dueDate: task.dueDate, estimateMinutes: null, checklist: [], links: [], blockedBy: [], order: Date.now(), commentCount: 0,
      createdBy: form.createdBy, createdAt: at, updatedAt: at, completedAt: status.kind === "done" ? Date.now() : null,
    });
    tx.create(ref.collection("activity").doc(), { actorId: form.createdBy, text: `got this from the form “${oneLine(form.title)}”`, createdAt: at });
    // Inbox only. Strangers must not be able to make the app send email.
    for (const recipientId of assigneeIds) {
      tx.create(ws.collection("notifications").doc(), {
        recipientId, actorId: form.createdBy, kind: "assigned", title: oneLine(`New form answer: ${task.title}`, 200), body: `From “${oneLine(form.title)}”`,
        href: `l/${form.listId}?task=${ref.id}`, read: false, createdAt: at,
      });
    }
  });
  return { ok: true, thanks: form.thanks };
}
