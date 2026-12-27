import type { Firestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { adminAuth, adminDb } from "@/lib/server/admin";
import { runJobs, testReminder } from "@/lib/server/jobs";
import type { Workspace } from "@/lib/types";
import { clockLabel, daysLabel, isOverToday, nextReminder, reminderDue, sentToday } from "@/lib/update-reminder";

const at = (iso: string) => Date.parse(iso);
const weekdays = { enabled: true, time: "18:05", days: [1, 2, 3, 4, 5] };
const india = { timezone: "Asia/Kolkata", updateReminder: weekdays };

describe("when a reminder is due", () => {
  it("follows the workspace's own clock to the minute, and is caught up later that day", () => {
    expect(reminderDue(india, at("2026-01-05T12:34:59Z"))).toBeNull(); // 18:04 on a Monday
    expect(reminderDue(india, at("2026-01-05T12:35:00Z"))).toBe("2026-01-05");
    expect(reminderDue(india, at("2026-01-05T18:29:00Z"))).toBe("2026-01-05"); // 23:59
    expect(reminderDue(india, at("2026-01-05T18:30:00Z"))).toBeNull(); // Tuesday 00:00
  });
  it("skips other days, and when it is off or done", () => {
    const now = at("2026-01-05T13:00:00Z");
    expect(reminderDue(india, at("2026-01-04T13:00:00Z"))).toBeNull(); // Sunday
    expect(reminderDue({ ...india, updateReminder: { ...weekdays, days: [0] } }, at("2026-01-04T13:00:00Z"))).toBe("2026-01-04");
    expect(reminderDue({ ...india, updateReminder: { ...weekdays, enabled: false } }, now)).toBeNull();
    expect(reminderDue({ timezone: "UTC" }, now)).toBeNull();
    expect(reminderDue({ ...india, lastUpdateReminder: "2026-01-05_1805" }, now)).toBeNull();
    expect(reminderDue({ ...india, lastUpdateReminder: "2026-01-05_0900" }, now)).toBe("2026-01-05"); // moved to a later time
  });
  it("still goes out today when it is set to a time that is already over", () => {
    expect([at("2026-01-05T12:34:00Z"), at("2026-01-05T12:35:00Z"), at("2026-01-04T12:35:00Z")].map((t) => isOverToday(weekdays, "Asia/Kolkata", t))).toEqual([false, true, false]);
    expect(reminderDue({ ...india, updateReminder: { ...weekdays, time: "09:00" } }, at("2026-01-05T17:00:00Z"))).toBe("2026-01-05");
    expect(sentToday(india, at("2026-01-05T13:00:00Z"))).toBeNull();
    expect(sentToday({ ...india, lastUpdateReminder: "2026-01-05_1805", lastUpdateReminderCount: 3 }, at("2026-01-05T13:00:00Z"))).toBe(3);
    expect(sentToday({ ...india, lastUpdateReminder: "2026-01-04_1805", lastUpdateReminderCount: 3 }, at("2026-01-05T13:00:00Z"))).toBeNull();
    expect(nextReminder(india, at("2026-01-05T12:00:00Z"))).toBe("2026-01-05");
    expect(nextReminder(india, at("2026-01-09T13:00:00Z"))).toBe("2026-01-12"); // Friday evening, so Monday
  });
  it("is easy to read", () => {
    expect(["00:00", "09:05", "12:30", "18:00"].map(clockLabel)).toEqual(["12:00 am", "9:05 am", "12:30 pm", "6:00 pm"]);
    expect([[1, 2, 3, 4, 5], [6, 0, 1, 2, 3, 4, 5], [5, 1], [6, 0], [0, 6, 5]].map(daysLabel)).toEqual(["Mon to Fri", "every day", "Mon, Fri", "Sat, Sun", "Fri to Sun"]);
  });
});

describe("sending it", () => {
  const id = `remind-${Date.now().toString(36)}`;
  const [ann, bob, cat, dan] = ["ann", "bob", "cat", "dan"].map((n) => `${n}-${id}`);
  const NOW = at("2026-01-05T18:10:00Z");
  let db: Firestore;
  const ws = () => db.doc(`workspaces/${id}`);
  const run = (now = NOW) => runJobs(db, now, id);
  const outbox = async () => (await db.collection("devOutbox").where("key", ">=", `reminder/${id}`).where("key", "<", `reminder/${id}~`).get()).docs.map((d) => d.data());
  const pushes = async () => (await Promise.all([ann, bob, cat, dan].map((uid) => db.collection("devOutbox").where("to", "==", uid).get()))).flatMap((s) => s.docs.map((d) => d.data()));
  const notes = async () => (await ws().collection("notifications").where("kind", "==", "reminder").get()).docs.map((d) => d.data());

  beforeAll(async () => {
    db = adminDb();
    for (const uid of [ann, bob, cat, dan]) {
      await adminAuth().createUser({ uid, email: `${uid}@example.com`, emailVerified: true });
      await db.doc(`users/${uid}/devices/device-${uid}`).set({ token: `token-${uid}`, label: "Chrome", createdAt: 1, lastSeenAt: 1 });
    }
    await db.doc(`users/${cat}`).set({ prefs: { emailReminder: false } });
    await db.doc(`users/${dan}`).set({ prefs: { pushReminder: false } });
  });
  beforeEach(async () => {
    await ws().set({ name: "Remind", color: "#000", ownerId: ann, memberIds: [ann, bob, cat, dan], roles: {}, timezone: "UTC", digestHour: 9, digestEnabled: false, updateReminder: weekdays });
    await ws().collection("members").doc(bob).set({ name: "Bob" });
  });
  afterAll(async () => {
    await db.recursiveDelete(ws());
    for (const uid of [ann, bob, cat, dan]) await db.recursiveDelete(db.doc(`users/${uid}`));
    await adminAuth().deleteUsers([ann, bob, cat, dan]);
  });

  it("reaches everyone who has not posted, once, and respects what each person turned off", async () => {
    await ws().collection("updates").doc(`2026-01-05_${ann}`).set({ day: "2026-01-05", authorId: ann });
    await ws().collection("updates").doc(`2026-01-04_${bob}`).set({ day: "2026-01-04", authorId: bob });
    expect((await run(at("2026-01-05T18:04:00Z"))).updateReminders).toBe(0);
    const runs = await Promise.all([run(), run(), run()]);
    await run(NOW + 3_600_000);
    expect(runs.reduce((n, r) => n + r.updateReminders, 0)).toBe(3);
    expect((await notes()).map((n) => n.recipientId).sort()).toEqual([bob, cat, dan].sort());
    expect((await notes())[0]).toMatchObject({ href: "updates", read: false });
    const mails = await outbox();
    expect(mails.map((m) => m.to).sort()).toEqual([`${bob}@example.com`, `${dan}@example.com`].sort());
    expect(mails.find((m) => m.to.startsWith("bob"))!.text).toMatch(/Hi Bob, .*Monday, 5 January[\s\S]*\/updates/);
    expect((await pushes()).map((p) => [p.to, p.title, p.url]).sort()).toEqual([bob, cat].map((u) => [u, "Time for your daily update", `/w/${id}/updates`]).sort());
    expect((await ws().get()).data()!.lastUpdateReminder).toBe("2026-01-05_1805");
    expect((await ws().get()).data()!.lastUpdateReminderCount).toBe(3);
  });
  it("sends a test to one person, also after posting, and says what did not work", async () => {
    const w = { ...(await ws().get()).data(), id } as Workspace;
    expect(await testReminder(db, w, ann, NOW)).toEqual({ email: null, notification: null });
    expect((await db.collection("devOutbox").where("key", "==", `reminder-test/${id}-${ann}-${NOW}`).get()).size).toBe(1);
    expect((await testReminder(db, w, dan, NOW)).notification).toMatch(/turned off/);
    expect((await ws().get()).data()!.lastUpdateReminder).toBe(w.lastUpdateReminder);
    for (const uid of [ann, dan]) await ws().collection("notifications").doc(`reminder_test_${uid}_${NOW}`).delete();
  });
  it("goes out again the same day only when an admin moved it to a later time", async () => {
    const before = (await notes()).length;
    await run(NOW + 60_000);
    expect(await notes()).toHaveLength(before);
    await ws().update({ updateReminder: { ...weekdays, time: "20:00" } });
    expect((await run(at("2026-01-05T20:00:00Z"))).updateReminders).toBe(3);
  });
});
