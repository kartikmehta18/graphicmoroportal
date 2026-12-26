import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultStatuses } from "@/lib/constants";
import { digestDue, digestFor, localTime, type DigestSource } from "@/lib/server/digest";
import { explain, shouldRetry } from "@/lib/server/email";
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
    expect(localTime(at("2026-01-05T18:30:00Z"), "Asia/Kolkata")).toEqual({ day: "2026-01-06", hour: 0, weekend: false });
    expect(localTime(at("2026-07-01T07:00:00Z"), "Europe/London").hour).toBe(8);
    expect(localTime(at("2026-01-04T07:00:00Z"), "Not/AZone")).toEqual({ day: "2026-01-04", hour: 7, weekend: true });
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
    await expect(sendEmail({ to: "a@example.com", subject: "s", html: "h", text: "t", key: "invite/1" })).rejects.toMatchObject({ status: 503, message: expect.stringContaining("RESEND_API_KEY") });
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
