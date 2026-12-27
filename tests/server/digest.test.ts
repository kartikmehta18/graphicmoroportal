import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultStatuses } from "@/lib/constants";
import { dayStart, isDay, localTime } from "@/lib/dates";
import { digestDue, digestFor, type DigestSource } from "@/lib/server/digest";
import { explain, shouldRetry } from "@/lib/server/email";
import { explainGmail, shouldRetryGmail } from "@/lib/server/gmail";
import { parseServiceAccount } from "@/lib/server/admin";
import type { DailyUpdate, Space, Task, TaskList } from "@/lib/types";

const at = (iso: string) => Date.parse(iso);
const ws = { digestEnabled: true, digestHour: 9, timezone: "Asia/Kolkata" };

describe("when a digest goes out", () => {
  it("uses the workspace's own clock", () => {
    expect(digestDue(ws, at("2026-01-05T03:29:00Z"))).toBeNull(); // 08:59
    expect(digestDue(ws, at("2026-01-05T03:30:00Z"))).toBe("2026-01-05"); // 09:00
    expect(digestDue({ ...ws, timezone: "America/Los_Angeles" }, at("2026-01-06T02:00:00Z"))).toBe("2026-01-05");
  });
  it("catches up later the same day, once", () => {
    expect(digestDue(ws, at("2026-01-05T15:00:00Z"))).toBe("2026-01-05");
    expect(digestDue({ ...ws, lastDigestDay: "2026-01-05" } as typeof ws, at("2026-01-05T15:00:00Z"))).toBeNull();
    expect(digestDue({ ...ws, lastDigestDay: "2026-01-04" } as typeof ws, at("2026-01-05T15:00:00Z"))).toBe("2026-01-05");
  });
  it("treats midnight as hour 0, follows daylight saving and survives a bad timezone", () => {
    expect(localTime(at("2026-01-05T18:30:00Z"), "Asia/Kolkata")).toEqual({ day: "2026-01-06", hour: 0, minute: 0, weekend: false });
    expect(localTime(at("2026-07-01T07:00:00Z"), "Europe/London").hour).toBe(8);
    expect(localTime(at("2026-01-04T07:00:00Z"), "Not/AZone")).toEqual({ day: "2026-01-04", hour: 7, minute: 0, weekend: true });
  });
  it("knows when a day begins on another clock, also when the clocks change", () => {
    expect(dayStart("2026-01-06", "Asia/Kolkata")).toBe(at("2026-01-05T18:30:00Z"));
    expect(dayStart("2026-03-29", "Europe/London")).toBe(at("2026-03-29T00:00:00Z"));
    expect(dayStart("2026-03-30", "Europe/London")).toBe(at("2026-03-29T23:00:00Z"));
    expect(dayStart("2026-07-01", "Pacific/Kiritimati")).toBe(at("2026-06-30T10:00:00Z"));
    expect(dayStart("2026-07-01", "Etc/GMT+12")).toBe(at("2026-07-01T12:00:00Z"));
    expect(dayStart("2026-07-01", "Not/AZone")).toBe(at("2026-07-01T00:00:00Z"));
    expect(["2026-02-28", "2026-02-30", "2026-13-01", "26-01-01", ""].map(isDay)).toEqual([true, false, false, false, false]);
  });
  it("stays quiet when turned off", () => expect(digestDue({ ...ws, digestEnabled: false }, at("2026-01-05T15:00:00Z"))).toBeNull());
});

const task = (over: Partial<Task>) => ({ id: "t", listId: "l1", spaceId: "s1", title: "T", statusId: "todo", assigneeIds: ["ann"], dueDate: "2026-01-05", completedAt: null, ...over }) as Task;
const update = (over: Partial<DailyUpdate>) => ({ id: "u", day: "2026-01-05", authorId: "ann", blockers: "", ...over }) as DailyUpdate;
const source = (over: Partial<DigestSource>): DigestSource => ({
  day: "2026-01-05", weekend: false, baseUrl: "https://app.test/w/1", memberIds: ["ann", "bob"], name: (id) => id, tasks: [], updates: [],
  spaces: [{ id: "s1", statuses: defaultStatuses() } as Space], lists: [{ id: "l1", name: "Launch" } as TaskList], ...over,
});
describe("what a digest says", () => {
  it("splits my open tasks into overdue and due today", () => {
    const d = digestFor("ann", source({ tasks: [task({ title: "Now" }), task({ title: "Late", dueDate: "2026-01-02" }), task({ title: "Later", dueDate: "2026-01-06" }), task({ title: "Finished", statusId: "done" }), task({ title: "Bob's", assigneeIds: ["bob"] })] }))!;
    expect(d.overdue.map((x) => x.text)).toEqual(["Late"]);
    expect(d.dueToday).toEqual([{ text: "Now", note: "Launch", href: "https://app.test/w/1/l/l1?task=t" }]);
  });
  it("lists blockers of current teammates from today and yesterday, not my own", () => {
    const d = digestFor("ann", source({ updates: [update({ blockers: "mine" }), update({ authorId: "bob", day: "2026-01-04", blockers: "Waiting for copy" }), update({ authorId: "bob", day: "2026-01-02", blockers: "old" }), update({ authorId: "gone", blockers: "left" })] }))!;
    expect(d.blockers).toEqual([{ text: "bob: Waiting for copy", note: "yesterday" }]);
    expect(d.needsUpdate).toBe(false);
  });
  it("is skipped when there is nothing to say", () => {
    expect(digestFor("ann", source({ updates: [update({})] }))).toBeNull();
    expect(digestFor("ann", source({}))).toMatchObject({ needsUpdate: true });
    expect(digestFor("ann", source({ weekend: true }))).toBeNull();
    expect(digestFor("ann", source({ reminded: true }))).toBeNull(); // the team has a reminder of its own
  });
});

describe("email failures", () => {
  const e = (name: string, statusCode: number | null) => ({ name, statusCode, message: "secret detail" });
  it("retries only what may pass by itself", () => {
    expect([e("application_error", null), e("rate_limit_exceeded", 429), e("internal_server_error", 500)].map(shouldRetry)).toEqual([true, true, true]);
    expect([e("validation_error", 403), e("missing_api_key", 401), e("daily_quota_exceeded", 429), e("validation_error", 422)].map(shouldRetry)).toEqual([false, false, false, false]);
  });
  it("explains the test-sender limit without repeating the service's message", () => {
    expect(explain(e("validation_error", 403)).message).toMatch(/until your own domain is verified/i);
    expect(explain(e("validation_error", 403)).message).not.toContain("secret");
  });
});

const mail = { to: "a@example.com", subject: "s", html: "h", text: "t", key: "invite/1" };
describe("sending through Gmail", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.doUnmock("nodemailer"); vi.resetModules(); });
  /** Gmail answers with each of these in turn. */
  const setUp = async (answers: (Error | null)[]) => {
    vi.stubEnv("NEXT_PUBLIC_USE_EMULATORS", "");
    vi.stubEnv("RESEND_API_KEY", "re_fake_for_tests");
    vi.stubEnv("SMTP_USER", " studio@gmail.com ");
    vi.stubEnv("SMTP_PASSWORD", "abcd efgh ijkl mnop");
    const logs = [vi.spyOn(console, "info"), vi.spyOn(console, "error")].map((s) => s.mockImplementation(() => {}));
    const sent: Record<string, unknown>[] = [];
    const options: { auth?: object }[] = [];
    vi.resetModules();
    vi.doMock("nodemailer", () => ({ default: { createTransport: (o: object) => { options.push(o); return { close: () => {}, sendMail: async (m: Record<string, unknown>) => { sent.push(m); const e = answers.shift(); if (e) throw e; } }; } } }));
    const { sendEmail } = await import("@/lib/server/email");
    return { sendEmail, sent, options, logged: () => JSON.stringify(logs.map((l) => l.mock.calls)) };
  };
  const failure = (f: object) => Object.assign(new Error("abcdefghijklmnop"), f);
  it("comes before Resend, sends as the Gmail account and tries again when Gmail is busy", async () => {
    const g = await setUp([failure({ code: "EENVELOPE", responseCode: 451, response: "451 4.3.0 try later" }), null]);
    const id = await g.sendEmail(mail);
    expect(g.options[0]).toMatchObject({ host: "smtp.gmail.com", secure: true, auth: { user: "studio@gmail.com", pass: "abcdefghijklmnop" } });
    expect(g.sent).toHaveLength(2);
    expect(g.sent[1]).toMatchObject({ to: "a@example.com", from: { name: "GM Updates", address: "studio@gmail.com" }, messageId: id });
    expect(g.sent[0].messageId).toBe(id);
    expect(g.logged()).not.toContain("abcdefghijklmnop");
  });
  it("does not repeat a wrong password, and never shows it", async () => {
    const g = await setUp([failure({ code: "EAUTH", responseCode: 535, response: "535 5.7.8" })]);
    await expect(g.sendEmail(mail)).rejects.toMatchObject({ status: 503, message: expect.stringContaining("app password") });
    expect(g.sent).toHaveLength(1);
    expect(g.logged()).not.toContain("abcdefghijklmnop");
  });
  it("only tries again when the message was certainly not taken", () => {
    expect([{ code: "ECONNECTION", command: "CONN" }, { code: "EDNS" }, { responseCode: 421 }].map(shouldRetryGmail)).toEqual([true, true, true]);
    expect([{ code: "ESOCKET", command: "DATA" }, { responseCode: 550 }, { responseCode: 550, response: "550 5.4.5 Daily user sending limit exceeded" }, { responseCode: 454, code: "EAUTH" }].map(shouldRetryGmail)).toEqual([false, false, false, false]);
    expect(explainGmail({ responseCode: 550, response: "550 5.4.5 Daily user sending limit exceeded" }).message).toMatch(/limit for today/);
  });
});

describe("sending through Resend", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  it("retries with the same idempotency key, then returns the id", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_EMULATORS", "");
    vi.stubEnv("RESEND_API_KEY", "re_fake_for_tests");
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const calls: Request[] = [];
    const answers = [new Response(JSON.stringify({ name: "rate_limit_exceeded", statusCode: 429, message: "slow" }), { status: 429, headers: { "retry-after": "1" } }), Response.json({ id: "email-1" })];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => { calls.push(new Request(url, init)); return answers.shift()!; });
    const { sendEmail } = await import("@/lib/server/email");
    const t = Date.now();
    expect(await sendEmail({ to: "a@example.com", subject: "s", html: "h", text: "t", key: "invite/1" })).toBe("email-1");
    expect(Date.now() - t).toBeGreaterThanOrEqual(990);
    expect(calls.map((c) => c.headers.get("idempotency-key"))).toEqual(["invite/1", "invite/1"]);
    expect(JSON.stringify(info.mock.calls)).toContain("email-1");
    expect(JSON.stringify(info.mock.calls)).not.toContain("re_fake");
  });
  it("says what to set up when there is no key", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_EMULATORS", "");
    vi.stubEnv("RESEND_API_KEY", "");
    const { sendEmail } = await import("@/lib/server/email");
    await expect(sendEmail({ to: "a@example.com", subject: "s", html: "h", text: "t", key: "invite/1" })).rejects.toMatchObject({ status: 503, message: expect.stringContaining("SMTP_USER") });
  });
});

describe("the address in emails", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("is APP_URL, except when a hosted site was given someone's own computer", async () => {
    const { appUrl } = await import("@/lib/server/email");
    vi.stubEnv("APP_URL", "http://localhost:3000");
    expect(appUrl()).toBe("http://localhost:3000");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "team.vercel.app");
    expect(appUrl()).toBe("https://team.vercel.app");
    vi.stubEnv("APP_URL", "https://updates.example.com/");
    expect(appUrl()).toBe("https://updates.example.com");
  });
});

describe("the Firebase server package", () => {
  it("loads where require() can't open ES modules, as on Vercel", async () => {
    const { execFileSync } = await import("node:child_process");
    const code = 'require("firebase-admin/app"); require("firebase-admin/auth"); require("firebase-admin/firestore"); require("firebase-admin/messaging"); console.log("ok")';
    expect(execFileSync(process.execPath, ["--no-experimental-require-module", "-e", code], { encoding: "utf8" })).toContain("ok");
  });
});

describe("service account", () => {
  it("repairs escaped newlines and explains what is missing", () => {
    const raw = JSON.stringify({ project_id: "p", client_email: "c", private_key: "A\\nB" });
    expect(parseServiceAccount(raw).privateKey).toBe("A\nB");
    expect(() => parseServiceAccount("")).toThrow(/FIREBASE_SERVICE_ACCOUNT/);
    expect(() => parseServiceAccount("{oops")).toThrow(/whole JSON file/);
  });
});
