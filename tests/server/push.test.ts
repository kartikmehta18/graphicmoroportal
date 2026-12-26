import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { MulticastMessage } from "firebase-admin/messaging";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isQuiet, readPrefs, wantsChat, wantsItem } from "@/lib/push/rules";
import { adminAuth, adminDb } from "@/lib/server/admin";
import { runJobs } from "@/lib/server/jobs";
import { pushChatMessage, pushNotifications, pushTest, registerDevice, type PushClient } from "@/lib/server/push";

// Shares the emulator with a running app, so it uses its own workspace and people, and clears only those.
const id = `push-${Date.now().toString(36)}`;
const [ann, bob, cat, dan] = ["ann", "bob", "cat", "dan"].map((n) => `${n}-${id}`);
const gone = `gone-${id}`;
const everyone = [ann, bob, cat, dan, gone];
const NOW = Date.parse("2026-01-05T10:00:00Z");
let db: Firestore;
const ws = () => db.doc(`workspaces/${id}`);
const prefs = (uid: string, p: object) => db.doc(`users/${uid}`).set({ prefs: p });
const tokenOf = (uid: string) => `token-${uid}`;
let n = 0;
async function item(over: object) {
  const key = `n${++n}`;
  await ws().collection("notifications").doc(key).set({ recipientId: bob, actorId: ann, kind: "assigned", title: "Assigned to you: Logo", body: "", href: "l/l1?task=t1", read: false, createdAt: FieldValue.serverTimestamp(), ...over });
  return key;
}
async function message(channel: string, over: object = {}, reply?: string) {
  const c = ws().collection(`channels/${channel}/messages`);
  const r = reply ? c.doc(reply).collection("replies").doc(`m${++n}`) : c.doc(`m${++n}`);
  await r.set({ authorId: ann, text: "Hello **team**", mentions: [], createdAt: Timestamp.now(), ...over });
  return r.id;
}
/** Stands in for Firebase Messaging and remembers which people were reached. */
function fake(errors: Record<string, { code: string; message?: string }> = {}) {
  const sent: { to: string[]; data: Record<string, string> }[] = [];
  const topics: (string | undefined)[] = [];
  const client: PushClient = {
    sendEachForMulticast: async (m: MulticastMessage) => {
      topics.push(m.webpush?.headers?.Topic);
      sent.push({ to: m.tokens.filter((t) => !errors[t]).map((t) => t.replace("token-", "")).sort(), data: m.data! });
      const responses = m.tokens.map((t) => (errors[t] ? { success: false, error: errors[t] } : { success: true, messageId: "x" }));
      return { responses, successCount: 0, failureCount: 0 } as never;
    },
  };
  return { client, sent, topics };
}
const outbox = async (uid: string) => (await db.collection("devOutbox").where("to", "==", uid).get()).docs.map((d) => d.data());

beforeAll(async () => {
  db = adminDb();
  await ws().set({ name: "Push", color: "#000", ownerId: ann, memberIds: [ann, bob, cat, dan], roles: { [ann]: "owner", [bob]: "member", [cat]: "member", [dan]: "member" }, timezone: "UTC", digestHour: 9, digestEnabled: false });
  await ws().collection("members").doc(ann).set({ name: "Ann Lee" });
  const channel = (key: string, over: object) => ws().collection("channels").doc(key).set({ type: "channel", name: key, private: false, memberIds: [ann, bob, cat, gone], createdBy: ann, lastMessageAt: null, lastMessageBy: null, ...over });
  await channel("news", {});
  await channel("secret", { private: true, memberIds: [ann, bob] });
  await channel("dm_1", { type: "dm", name: "", private: true, memberIds: [ann, bob] });
});
beforeEach(async () => {
  await Promise.all(everyone.map((uid) => db.doc(`users/${uid}`).delete()));
  await Promise.all(everyone.map((uid) => registerDevice(db, uid, { deviceId: `browser-${uid}`, token: tokenOf(uid), label: "Chrome on Windows" }, 1)));
});
afterAll(async () => {
  await db.recursiveDelete(ws());
  for (const uid of everyone) {
    await db.recursiveDelete(db.doc(`users/${uid}`));
    (await db.collection("devOutbox").where("to", "==", uid).get()).docs.forEach((d) => void d.ref.delete());
    (await db.collection("pushTokens").where("uid", "==", uid).get()).docs.forEach((d) => void d.ref.delete());
  }
});

describe("choices", () => {
  it("has defaults for people who never chose, and survives nonsense", () => {
    for (const saved of [undefined, null, "x", { emailAssigned: false }]) {
      const p = readPrefs(saved);
      expect(wantsItem(p, { kind: "update", href: "updates" }) && wantsChat(p, false) && !isQuiet(p.quiet, NOW)).toBe(true);
    }
    expect(isQuiet({ from: "25:00", to: "x", timezone: "Nowhere" }, NOW)).toBe(false);
    expect(isQuiet({ from: "09:00", to: "11:00", timezone: "Nowhere" }, NOW)).toBe(true); // counts as UTC
  });
  it("knows quiet hours across midnight, in the person’s own timezone", () => {
    const at = (t: string) => Date.parse(`2026-01-05T${t}:00Z`);
    const night = { from: "22:00", to: "07:00", timezone: "UTC" };
    expect(["21:59", "22:00", "23:59", "00:00", "06:59", "07:00", "12:00"].map((t) => isQuiet(night, at(t)))).toEqual([false, true, true, true, true, false, false]);
    const noon = { from: "12:00", to: "13:00", timezone: "UTC" };
    expect(["11:59", "12:00", "12:59", "13:00"].map((t) => isQuiet(noon, at(t)))).toEqual([false, true, true, false]);
    expect(isQuiet({ ...night, timezone: "Asia/Kolkata" }, at("17:00"))).toBe(true); // 22:30 there
    expect(isQuiet({ ...night, timezone: "Asia/Kolkata" }, at("02:00"))).toBe(false); // 07:30 there
    expect(isQuiet({ from: "08:00", to: "08:00", timezone: "UTC" }, at("08:00"))).toBe(false);
  });
  it("has a switch for every kind", () => {
    const off = readPrefs({ pushAssigned: false, pushMentions: false, pushComments: false, pushUpdates: false, pushPosts: false, pushDue: false, pushChat: "off" });
    for (const kind of ["assigned", "mention", "comment", "update", "post", "due", "chat"] as const) {
      expect(wantsItem(off, { kind, href: "chat/news" })).toBe(false);
      expect(wantsItem(readPrefs({}), { kind, href: "chat/news" })).toBe(true);
    }
    expect(wantsChat(readPrefs({ pushChat: "direct" }), true)).toBe(true);
    expect(wantsChat(readPrefs({ pushChat: "direct" }), false)).toBe(false);
    expect(wantsItem(readPrefs({ pushChat: "off" }), { kind: "mention", href: "l/l1?task=t" })).toBe(true);
  });
});

describe("inbox items", () => {
  it("reaches the recipient once, even when asked twice at the same time", async () => {
    const { client, sent } = fake();
    const key = await item({ body: "See [the brief](https://x.y) **now**" });
    const ask = () => pushNotifications(db, id, [key], { actorId: ann, client });
    expect((await Promise.all([ask(), ask()])).flat().sort()).toEqual(["already-sent", "sent"]);
    expect(await ask()).toEqual(["already-sent"]);
    expect(sent).toEqual([{ to: [bob], data: { title: "Assigned to you: Logo", body: "See the brief now", url: `/w/${id}/l/l1?task=t1`, tag: key } }]);
  });
  it("only for the person who caused it, never to yourself, and not to people who left", async () => {
    const { client, sent } = fake();
    const [a, self, left] = [await item({}), await item({ recipientId: ann }), await item({ recipientId: gone })];
    expect(await pushNotifications(db, id, [a, "missing"], { actorId: cat, client })).toEqual(["not-found", "not-found"]);
    expect(await pushNotifications(db, id, [self, left], { actorId: ann, client })).toEqual(["not-found", "not-a-member"]);
    await expect(pushNotifications(db, id, [a], { actorId: gone, client })).rejects.toMatchObject({ status: 403 });
    expect(sent).toEqual([]);
  });
  it("respects switches and quiet hours", async () => {
    const { client, sent } = fake();
    await prefs(bob, { pushAssigned: false, quiet: { from: "22:00", to: "07:00", timezone: "UTC" } });
    const [assigned, comment] = [await item({}), await item({ kind: "comment" })];
    const night = Date.parse("2026-01-05T23:00:00Z");
    expect(await pushNotifications(db, id, [assigned, comment], { actorId: ann, client, now: night })).toEqual(["turned-off", "quiet"]);
    expect(await pushNotifications(db, id, [assigned, comment], { actorId: ann, client, now: NOW })).toEqual(["turned-off", "sent"]);
    expect(sent.map((s) => s.to)).toEqual([[bob]]);
  });
  it("keeps private channels private", async () => {
    const { client, sent } = fake();
    await ws().collection("posts").doc("p-secret").set({ status: "published", channelId: "secret" });
    await ws().collection("posts").doc("p-open").set({ status: "published", channelId: "news" });
    const made = [
      await item({ recipientId: cat, kind: "mention", href: "chat/secret" }), await item({ recipientId: bob, kind: "mention", href: "chat/secret?thread=m1" }),
      await item({ recipientId: cat, kind: "post", href: "planner?post=p-secret" }), await item({ recipientId: dan, kind: "post", href: "planner?post=p-open" }),
      await item({ recipientId: cat, kind: "mention", href: "chat/deleted" }),
    ];
    expect(await pushNotifications(db, id, made, { actorId: ann, client })).toEqual(["no-access", "sent", "no-access", "sent", "no-access"]);
    expect(sent.map((s) => s.to[0]).sort()).toEqual([bob, dan].sort());
  });
  it("never links outside the app", async () => {
    const { client, sent } = fake();
    await pushNotifications(db, id, [await item({ href: "https://bad.example/x" })], { actorId: ann, client });
    expect(sent[0].data.url).toBe(`/w/${id}/inbox`);
  });
});

describe("chat", () => {
  const at = (channelId: string, messageId: string, replyId?: string) => ({ workspaceId: id, channelId, messageId, replyId });
  it("reaches the members of the channel, but not its author, outsiders or people who left", async () => {
    const { client, sent } = fake();
    const m = await message("news");
    const ask = () => pushChatMessage(db, ann, at("news", m), { client });
    expect((await Promise.all([ask(), ask()])).sort()).toEqual(["already-sent", "sent"]);
    expect(sent).toEqual([{ to: [bob, cat].sort(), data: { title: "Ann Lee in #news", body: "Hello team", url: `/w/${id}/chat/news`, tag: "chat-news" } }]);
  });
  it("waiting messages of one conversation replace each other, inbox items do not", async () => {
    const { client, topics } = fake();
    for (const c of ["news", "news", "dm_1"]) await pushChatMessage(db, ann, at(c, await message(c)), { client });
    await pushNotifications(db, id, [await item({})], { actorId: ann, client });
    expect(topics[0]).toMatch(/^[\w-]{1,32}$/); // the limit of the web push standard
    expect([topics[1] === topics[0], topics[2] === topics[0], topics[3]]).toEqual([true, false, undefined]);
  });
  it("follows the chat setting, with direct messages apart", async () => {
    const { client, sent } = fake();
    await prefs(bob, { pushChat: "direct" });
    await prefs(cat, { pushChat: "off" });
    expect(await pushChatMessage(db, ann, at("news", await message("news")), { client })).toBe("turned-off");
    expect(await pushChatMessage(db, ann, at("dm_1", await message("dm_1")), { client })).toBe("sent");
    expect(sent).toEqual([{ to: [bob], data: expect.objectContaining({ title: "Ann Lee" }) }]);
    await prefs(bob, { pushChat: "off" });
    expect(await pushChatMessage(db, ann, at("dm_1", await message("dm_1")), { client })).toBe("turned-off");
  });
  it("does not push twice for a mention or a reply that is already in the inbox", async () => {
    const { client, sent } = fake();
    await pushChatMessage(db, ann, at("news", await message("news", { mentions: [bob] })), { client });
    expect(sent.pop()!.to).toEqual([cat]);
    const parent = await message("news", { authorId: cat });
    await pushChatMessage(db, ann, at("news", parent, await message("news", {}, parent)), { client });
    expect(sent.pop()).toEqual({ to: [bob], data: expect.objectContaining({ title: "Ann Lee replied in #news", url: `/w/${id}/chat/news?thread=${parent}` }) });
    // Mentions are off, so nothing came from the inbox: the message itself still counts as chat.
    await prefs(bob, { pushMentions: false });
    await pushChatMessage(db, ann, at("news", await message("news", { mentions: [bob] })), { client });
    expect(sent.pop()!.to).toEqual([bob, cat].sort());
  });
  it("refuses other people’s messages, closed channels and old history", async () => {
    const { client, sent } = fake();
    const m = await message("secret");
    await expect(pushChatMessage(db, bob, at("secret", m), { client })).rejects.toMatchObject({ status: 404 });
    await expect(pushChatMessage(db, cat, at("secret", await message("secret", { authorId: cat })), { client })).rejects.toMatchObject({ status: 404 });
    await expect(pushChatMessage(db, gone, at("news", await message("news", { authorId: gone })), { client })).rejects.toMatchObject({ status: 403 });
    expect(await pushChatMessage(db, ann, at("news", await message("news", { createdAt: Timestamp.fromMillis(Date.now() - 3_600_000) })), { client })).toBe("too-old");
    expect(sent).toEqual([]);
  });
});

describe("devices", () => {
  it("a browser belongs to whoever registered it last", async () => {
    const shared = { deviceId: "shared-browser", token: `token-shared-${id}`, label: "Chrome on Windows" };
    await registerDevice(db, bob, shared);
    await registerDevice(db, cat, shared);
    expect((await db.doc(`users/${bob}/devices/shared-browser`).get()).exists).toBe(false);
    expect((await db.doc(`users/${cat}/devices/shared-browser`).get()).exists).toBe(true);
    await registerDevice(db, cat, { ...shared, token: `token-renewed-${id}` }, 5);
    expect((await db.doc(`users/${cat}/devices/shared-browser`).get()).data()).toMatchObject({ token: `token-renewed-${id}`, lastSeenAt: 5 });
    await db.doc(`users/${cat}/devices/shared-browser`).delete();
  });
  it("tells a browser that comes back whether it was removed or needs a new token", async () => {
    const d = { deviceId: "returning-1", token: `token-returning-${id}`, label: "Chrome" };
    const ref = db.doc(`users/${bob}/devices/returning-1`);
    expect(await registerDevice(db, bob, d)).toBe("saved");
    expect(await registerDevice(db, bob, { ...d, again: true })).toBe("saved");
    await ref.delete(); // in the list of devices
    expect(await registerDevice(db, bob, { ...d, again: true })).toBe("removed");
    expect((await ref.get()).exists).toBe(false);
    expect(await registerDevice(db, bob, d)).toBe("saved"); // turned on again
    const { client } = fake({ [d.token]: { code: "messaging/registration-token-not-registered" } });
    await pushNotifications(db, id, [await item({})], { actorId: ann, client });
    expect(await registerDevice(db, bob, { ...d, again: true })).toBe("expired");
    await registerDevice(db, bob, d);
    await registerDevice(db, cat, d); // someone else used this browser
    expect(await registerDevice(db, bob, { ...d, again: true })).toBe("expired");
    expect((await db.doc(`users/${cat}/devices/returning-1`).get()).exists).toBe(true);
    await db.doc(`users/${cat}/devices/returning-1`).delete();
  });
  it("forgets browsers that are gone and keeps the others", async () => {
    const add = (key: string) => registerDevice(db, bob, { deviceId: key, token: `token-${key}-${id}`, label: "Old" });
    await Promise.all(["expired-1", "invalid-1", "flaky-001"].map(add));
    const { client } = fake({
      [`token-expired-1-${id}`]: { code: "messaging/registration-token-not-registered" },
      [`token-invalid-1-${id}`]: { code: "messaging/invalid-argument", message: "The registration token is not a valid FCM registration token" },
      [`token-flaky-001-${id}`]: { code: "messaging/internal-error" },
    });
    expect(await pushNotifications(db, id, [await item({})], { actorId: ann, client })).toEqual(["sent"]);
    expect((await db.collection(`users/${bob}/devices`).get()).docs.map((d) => d.id).sort()).toEqual([`browser-${bob}`, "flaky-001"].sort());
    await db.doc(`users/${bob}/devices/flaky-001`).delete();
  });
  it("can be tried again when Firebase could not be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const key = await item({});
    const down = fake({ [tokenOf(bob)]: { code: "messaging/server-unavailable" } });
    expect(await pushNotifications(db, id, [key], { actorId: ann, client: down.client })).toEqual(["failed"]);
    const refused = fake({ [tokenOf(bob)]: { code: "messaging/mismatched-credential" } });
    await expect(pushTest(db, bob, `browser-${bob}`, id, refused.client)).rejects.toMatchObject({ status: 503, message: expect.stringContaining("FIREBASE_SERVICE_ACCOUNT") });
    expect(await pushNotifications(db, id, [key], { actorId: ann, client: fake().client })).toEqual(["sent"]);
    vi.restoreAllMocks();
  });
  it("says so when a person has none", async () => {
    await db.recursiveDelete(db.collection(`users/${dan}/devices`));
    expect(await pushNotifications(db, id, [await item({ recipientId: dan })], { actorId: ann, client: fake().client })).toEqual(["no-device"]);
    await expect(pushTest(db, dan, "browser-x", id, fake().client)).rejects.toMatchObject({ status: 404 });
  });
});

describe("scheduled job", () => {
  it("tells the owner and the team about a published post, once each, and only the channel when it is private", async () => {
    const post = (key: string, channelId: string) => ws().collection("posts").doc(key).set({ title: `Post ${key}`, body: "Hi", platforms: ["team"], status: "scheduled", scheduledAt: NOW - 60_000, publishedAt: null, remindedAt: null, channelId, ownerId: bob, mediaUrl: "", createdBy: ann, updatedBy: ann });
    await post("open1", "news");
    await post("closed1", "secret");
    for (const uid of [ann, bob]) await adminAuth().createUser({ uid, email: `${uid}@example.com`, emailVerified: true });
    try {
      await Promise.all([runJobs(db, NOW, id), runJobs(db, NOW, id)]);
      const titles = async (uid: string) => (await outbox(uid)).filter((m) => m.type === "push").map((m) => m.title).sort();
      expect(await titles(bob)).toEqual(["Published: Post closed1", "Published: Post open1"]);
      expect(await titles(cat)).toEqual(["Post published: Post open1"]);
      expect(await titles(dan)).toEqual(["Post published: Post open1"]);
      expect(await titles(ann)).toEqual([]);
    } finally { await adminAuth().deleteUsers([ann, bob]); }
  });
  it("pushes due notices once", async () => {
    await ws().update({ digestEnabled: true });
    await ws().collection("spaces").doc("s1").set({ name: "S", statuses: [{ id: "todo", name: "To do", color: "#000", kind: "open" }] });
    await ws().collection("tasks").doc("t9").set({ title: "Invoice", listId: "l1", spaceId: "s1", statusId: "todo", assigneeIds: [cat], dueDate: "2026-01-05", completedAt: null });
    await runJobs(db, NOW, id);
    await runJobs(db, NOW + 60_000, id);
    expect((await outbox(cat)).filter((m) => m.title === "Due today: Invoice")).toMatchObject([{ url: `/w/${id}/l/l1?task=t9` }]);
  });
  it("pushes what a due-date automation tells people and posts in a channel", async () => {
    await ws().collection("members").doc(dan).set({ name: "Dan" });
    await ws().collection("lists").doc("l1").set({ name: "Launch", spaceId: "s1", folderId: null, order: 1 });
    await ws().collection("automations").doc("a1").set({
      name: "Chase", enabled: true, spaceId: "s1", listId: null, trigger: { type: "due", offsetDays: 0 }, conditions: [], createdBy: ann, createdAt: 1,
      actions: [{ type: "notify", target: "user", userId: dan, text: "Please check the invoice" }, { type: "postToChannel", channelId: "news", text: "An invoice is due" }],
    });
    await runJobs(db, NOW, id);
    await runJobs(db, NOW + 60_000, id);
    expect((await outbox(dan)).filter((m) => m.title === "Please check the invoice")).toHaveLength(1);
    expect((await outbox(bob)).filter((m) => m.title === "Ann Lee in #news" && m.body.startsWith("An invoice is due"))).toHaveLength(1);
  });
});
