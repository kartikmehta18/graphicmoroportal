// Browser notifications between two people, against the local emulators. Nothing is sent to Google: pushes land in devOutbox.
// node tests/e2e/notifications.mjs [screenshot folder] [1 | 2]    1: turning on, updates, chat. 2: posts, choices, the service worker, signing out.
import { BASE, launch, newWorkspace, stamp } from "./helpers.mjs";
const shot = process.argv[2];
const part = process.argv[3];
const { browser, person, problems } = await launch();
const id = stamp();
const mail = (n) => `${n}.${id}@example.com`;
const step = (s) => console.log(`- ${s}`);
const skipped = [];
const check = (ok, what) => { if (!ok) throw new Error(`Check failed: ${what}`); };
const snap = (page, name) => (shot ? page.screenshot({ path: `${shot}/${name}.png` }) : null);
const FS = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const owner = { Authorization: "Bearer owner", "Content-Type": "application/json" };
const plain = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.stringValue ?? v.integerValue ?? v.booleanValue]));
async function pushes(uid) {
  const res = await fetch(`${FS}:runQuery`, { method: "POST", headers: owner, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "devOutbox" }], where: { fieldFilter: { field: { fieldPath: "to" }, op: "EQUAL", value: { stringValue: uid } } } } }) });
  return (await res.json()).filter((r) => r.document).map((r) => plain(r.document.fields)).filter((d) => d.type === "push");
}
const eventually = async (what, test) => {
  for (let i = 0; i < 60; i++) { const v = await test(); if (v) return v; await new Promise((r) => setTimeout(r, 250)); }
  throw new Error(`Timed out: ${what}`);
};
const uidOf = (page) => page.evaluate(async () => {
  const open = await new Promise((ok, no) => { const r = indexedDB.open("firebaseLocalStorageDb"); r.onsuccess = () => ok(r.result); r.onerror = no; });
  return new Promise((ok) => { const q = open.transaction("firebaseLocalStorage").objectStore("firebaseLocalStorage").getAll(); q.onsuccess = () => ok(q.result[0].value.uid); });
});
/**
 * Headless Chrome accepts notifications but never displays or lists them, so the test notes what the service worker
 * asks the browser to show. Like the browser, it keeps one entry per tag.
 */
let worker;
async function watchWorker(page) {
  const context = page.context();
  const mine = () => context.serviceWorkers().find((w) => w.url().endsWith("/firebase-messaging-sw.js"));
  worker = await eventually("service worker", mine);
  await worker.evaluate(() => {
    self.asked = new Map();
    const real = self.registration.showNotification.bind(self.registration);
    self.registration.showNotification = (title, o) => { self.asked.set(o.tag ?? `none-${self.asked.size}`, { title, body: o.body, tag: o.tag ?? "", url: o.data.url }); return real(title, o); };
  });
}
/** What was shown since the last time, one entry per tag. */
const shown = () => worker.evaluate(() => { const l = [...self.asked.values()]; self.asked.clear(); return l; });
/** Nobody can press the browser's own Allow button in a test, so this stands in for it. */
async function answerAllow(page) {
  await page.exposeFunction("pressAllow", () => page.context().grantPermissions(["notifications"]));
  await page.evaluate(() => { Notification.requestPermission = async () => { window.asked = (window.asked ?? 0) + 1; await window.pressAllow(); return "granted"; }; });
}
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? { stringValue: v } : v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map((x) => ({ stringValue: x })) } } : typeof v === "number" ? { integerValue: v } : { mapValue: { fields: fields(v) } }]));
const patch = (path, data) => fetch(`${FS}/${path}?${Object.keys(data).map((k) => `updateMask.fieldPaths=${k}`).join("&")}`, { method: "PATCH", headers: owner, body: JSON.stringify({ fields: fields(data) }) });
const bar = (page) => page.getByRole("region", { name: "Turn on notifications" });

try {
  const asha = await person("Asha Rao", mail("asha"));
  const wid = await newWorkspace(asha, "Northwind Studio");
  const go = (page, path) => page.goto(`${BASE}/w/${wid}/${path}`);
  const settings = "settings?tab=notifications";

  const ben = await person("Ben Ortiz", mail("ben"));
  await ben.signIn();
  await ben.getByLabel("Workspace name").waitFor();
  const [ashaId, benId] = [await uidOf(asha), await uidOf(ben)];
  await patch(`workspaces/${wid}`, { memberIds: [ashaId, benId], roles: { [ashaId]: "owner", [benId]: "member" } });
  await patch(`workspaces/${wid}/members/${benId}`, { name: "Ben Ortiz", email: mail("ben"), title: "", photoURL: null, joinedAt: 1 });
  const channelId = (await (await fetch(`${FS}/workspaces/${wid}/channels`, { headers: owner })).json()).documents[0].name.split("/").pop();
  await patch(`workspaces/${wid}/channels/${channelId}`, { memberIds: [ashaId, benId] });
  const say = async (text) => { await asha.locator("main textarea").first().fill(text); await asha.keyboard.press("Enter"); await asha.locator("main").getByText(text).first().waitFor(); };

  if (part !== "2") {
  console.log("  permission at first:", await asha.evaluate(() => Notification.permission));
  await bar(asha).waitFor();
  await snap(asha, "bar");
  await bar(asha).getByRole("button", { name: "Not now" }).click();
  await bar(asha).waitFor({ state: "detached" });
  await asha.reload();
  await asha.getByRole("heading", { level: 1 }).first().waitFor();
  await asha.waitForTimeout(1500);
  check(!(await bar(asha).count()), "Not now hides the bar after a reload");
  await asha.evaluate(() => localStorage.setItem("gm-push-later", String(Date.now() - 15 * 86_400_000)));
  await asha.reload();
  await bar(asha).waitFor();
  step("bar appears, Not now hides it, and it is back after 14 days");

  await go(ben, "today");
  await bar(ben).waitFor();
  await answerAllow(ben);
  check(!(await ben.evaluate(() => window.asked)), "the browser is not asked before the click");
  await bar(ben).getByRole("button", { name: "Turn on" }).click();
  await ben.getByText("Notifications are on").waitFor();
  await bar(ben).waitFor({ state: "detached" });
  await eventually("Ben's browser is registered", async () => (await (await fetch(`${FS}/users/${benId}/devices`, { headers: owner })).json()).documents?.length === 1);
  await go(ben, settings);
  await ben.getByText("On while the app is open").waitFor();
  await ben.getByText("(this browser)").waitFor();
  await snap(ben, "settings-on");
  await watchWorker(ben);
  step("Ben turns notifications on from the bar");

  await ben.getByRole("button", { name: "Send a test notification" }).click();
  await ben.getByText(/^Test sent/).waitFor();
  await eventually("test push", async () => (await pushes(benId)).some((p) => p.title === "Notifications work"));
  const test = await eventually("test shown", async () => { const l = await shown(); return l.length && l; });
  check(test[0].title === "Notifications work", "the test is shown by the service worker");
  step("test notification sent and shown");

  await go(asha, "updates");
  await asha.getByRole("textbox").first().fill("Finished the logo");
  await asha.getByRole("button", { name: /^Post/ }).first().click();
  await asha.getByText("Update posted").waitFor();
  const updates = () => pushes(benId).then((l) => l.filter((p) => p.title === "Asha Rao shared today’s update"));
  const [update] = await eventually("push for the update", async () => { const l = await updates(); return l.length && l; });
  check(/^\/w\/[\w-]+\/updates\?day=\d{4}-\d\d-\d\d$/.test(update.url), `update link, got ${update.url}`);
  const local = await eventually("update shown in the open tab", async () => { const l = await shown(); return l.length && l; });
  check(local.length === 1 && local[0].tag === update.tag && local[0].url === update.url, `shown once with the same tag, got ${JSON.stringify(local)}`);
  await ben.waitForFunction(() => document.title.startsWith("(1) "));
  await go(ben, "inbox");
  await ben.getByText("Asha Rao shared today’s update").waitFor();
  await ben.getByLabel("Kind of notification").selectOption("update");
  await ben.getByText("Asha Rao shared today’s update").waitFor();
  await snap(ben, "inbox");
  await ben.waitForTimeout(1500);
  check((await shown()).length === 0, "nothing old is replayed after a page load");
  check((await ben.title()).startsWith("(1) Inbox"), `title, got ${await ben.title()}`);
  await asha.getByRole("button", { name: "Edit your update" }).click();
  await asha.getByRole("textbox").first().fill("Finished the logo and the flyer");
  await asha.getByRole("button", { name: /Save/ }).first().click();
  await asha.getByText("Changes saved").waitFor();
  await asha.waitForTimeout(1500);
  check((await updates()).length === 1, "an edit is not news");
  check((await pushes(ashaId)).length === 0, "nobody is told about their own update");
  step("update: one inbox item and one push for Ben, none for an edit");

  await go(asha, `chat/${channelId}`);
  await asha.locator("main textarea").first().waitFor();
  await say("Lunch at one?");
  const chat = await eventually("chat push", async () => (await pushes(benId)).find((p) => p.body === "Lunch at one?"));
  check(chat.title === "Asha Rao in #general" && chat.url === `/w/${wid}/chat/${channelId}`, `chat push, got ${JSON.stringify(chat)}`);
  step("chat message pushed to Ben");

  }
  if (part !== "1") {
  if (part) { await ben.context().grantPermissions(["notifications"]); await go(ben, settings); await ben.getByText("On while the app is open").waitFor(); await watchWorker(ben); step("Ben allowed notifications before, so this browser is registered without asking"); }
  await go(asha, "planner");
  await asha.getByRole("button", { name: /New post/ }).first().click();
  const dialog = asha.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Summer offer");
  await dialog.getByRole("button", { name: "Instagram" }).or(dialog.getByRole("checkbox", { name: "Instagram" })).first().click();
  await dialog.getByRole("button", { name: "Save post" }).click();
  await asha.getByText("Post saved").waitFor();
  const list = await (await fetch(`${FS}/workspaces/${wid}/posts`, { headers: owner })).json();
  const postId = list.documents[0].name.split("/").pop();
  await go(asha, `planner?post=${postId}`);
  await dialog.getByRole("button", { name: "Mark as published" }).first().click();
  await asha.getByText("Marked as published").waitFor();
  const post = await eventually("post push", async () => (await pushes(benId)).find((p) => p.title === "Post published: Summer offer"));
  check(post.url === `/w/${wid}/planner?post=${postId}`, "post link");
  step("published post pushed to Ben");

  await go(ben, settings);
  await ben.getByLabel("Notify me: Chat").selectOption("off");
  await ben.getByRole("switch", { name: "Notify me: Assigned tasks" }).click();
  await ben.locator('[role=switch][aria-label="Notify me: Assigned tasks"][aria-checked=false]').waitFor();
  await ben.getByRole("switch", { name: "Use quiet hours" }).click();
  await ben.getByLabel("From").waitFor();
  await ben.waitForTimeout(800);
  await snap(ben, "settings-choices");
  await ben.getByRole("switch", { name: "Use quiet hours" }).click();
  const saved = await eventually("choices saved", async () => {
    const p = (await (await fetch(`${FS}/users/${benId}`, { headers: owner })).json()).fields.prefs.mapValue.fields;
    return p.pushChat.stringValue === "off" && "nullValue" in p.quiet && p;
  });
  check(saved.pushAssigned.booleanValue === false && saved.emailDigest.booleanValue === true, "the other choices are kept");
  const before = (await pushes(benId)).length;
  await go(asha, `chat/${channelId}`);
  await asha.locator("main textarea").first().waitFor();
  await say("Never mind");
  await asha.waitForTimeout(3000);
  check((await pushes(benId)).length === before, "chat off stops chat pushes");
  step("choices are saved and respected");

  // A real push message, handed to the service worker by the browser itself.
  await go(ben, "today");
  await ben.getByRole("heading", { level: 1 }).first().waitFor();
  await shown();
  const cdp = await ben.context().newCDPSession(ben);
  let registrationId;
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { registrationId = e.registrations.find((r) => r.scopeURL.startsWith(BASE) && !r.isDeleted)?.registrationId ?? registrationId; });
  await cdp.send("ServiceWorker.enable");
  await eventually("service worker registration", () => registrationId);
  const deliver = (data) => cdp.send("ServiceWorker.deliverPushMessage", { origin: BASE, registrationId, data: typeof data === "string" ? data : JSON.stringify({ data }) });
  await deliver({ title: "Post published: Summer offer", body: "Now live", url: `/w/${wid}/planner?post=${postId}`, tag: "event-1" });
  await deliver({ title: "Post published: Summer offer", body: "Now live", url: `/w/${wid}/planner?post=${postId}`, tag: "event-1" });
  await deliver({ title: "Odd link", body: "", url: "https://bad.example/w/x", tag: "event-2" });
  await deliver({ title: "Sneaky link", body: "", url: "/w/../login", tag: "event-3" });
  await deliver("not json");
  await ben.waitForTimeout(1500);
  const list2 = await shown();
  const byTag = Object.fromEntries(list2.map((n) => [n.tag, n]));
  check(list2.length === 4, `one per event, got ${JSON.stringify(list2)}`);
  check(byTag["event-1"].url === `/w/${wid}/planner?post=${postId}` && byTag["event-2"].url === "/start" && byTag["event-3"].url === "/start" && byTag[""].url === "/start", `links stay inside the app, got ${JSON.stringify(list2)}`);
  step("pushes are shown once each, with safe links only");

  await ben.evaluate(() => { window.sameTab = true; });
  // Nobody can click a system notification in a test, so the worker gets the click event by hand.
  await worker.evaluate((url) => {
    const e = new Event("notificationclick");
    Object.assign(e, { notification: { data: { url }, close() {} }, waitUntil(p) { p.catch((x) => console.error(String(x))); } });
    self.dispatchEvent(e);
  }, byTag["event-1"].url);
  await ben.waitForURL((u) => u.pathname.endsWith("/planner") && u.searchParams.get("post") === postId);
  await ben.getByRole("dialog").first().waitFor();
  check(await ben.evaluate(() => window.sameTab === true), "the page was not reloaded");
  step("a click opens the post in the open tab, without a reload");
  skipped.push("how the system draws a notification, and a real mouse click on it: headless Chrome does neither");
  check(await ben.evaluate(() => document.hasFocus() && document.visibilityState === "visible"), "Ben is looking at the post");
  await shown();
  await deliver({ title: "You are here", body: "", url: `/w/${wid}/planner?post=${postId}`, tag: "event-4" });
  await ben.waitForTimeout(1000);
  check(!(await shown()).length, "nothing pops up about the page being read");
  await deliver({ title: "Elsewhere", body: "", url: `/w/${wid}/inbox`, tag: "event-5" });
  await ben.waitForTimeout(1000);
  check((await shown()).length === 1, "another page of the open app is still announced");
  step("nothing pops up about the page you are looking at, everything else does");

  await go(ben, settings);
  await ben.getByRole("button", { name: "Turn off", exact: true }).click();
  await ben.getByText("Off in this browser", { exact: true }).waitFor();
  await ben.getByText("None yet.").waitFor();
  await ben.reload();
  await ben.getByText("Off in this browser", { exact: true }).waitFor();
  await ben.getByRole("button", { name: "Turn on", exact: true }).click();
  await ben.getByText("On while the app is open").waitFor();
  await ben.getByText("(this browser)").waitFor();
  step("off stays off after a reload, and on again works");

  // The same browser, another person.
  await ben.getByRole("button", { name: /Account|Ben Ortiz/ }).last().click();
  await ben.getByRole("menuitem", { name: "Sign out" }).click();
  await ben.waitForURL(/\/login/);
  const left = await (await fetch(`${FS}/users/${benId}/devices`, { headers: owner })).json();
  check(!left.documents, "signing out removes the browser");
  step("signing out removes this browser from Ben's list");

  const phone = await person("Asha Rao", mail("asha"), { width: 390, height: 844 });
  await phone.signIn();
  await go(phone, "today");
  await bar(phone).waitFor();
  await snap(phone, "phone-bar");
  await go(phone, settings);
  await phone.getByText("Off in this browser", { exact: true }).waitFor();
  await phone.waitForTimeout(500);
  check(await phone.evaluate(() => [document.documentElement, ...document.querySelectorAll("main .overflow-y-auto")].every((el) => el.scrollWidth <= el.clientWidth)), "fits a phone");
  await snap(phone, "phone-settings");
  await phone.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await phone.waitForTimeout(300);
  await snap(phone, "phone-settings-dark");
  step("fits 390px");
  }
  console.log("OK", wid);
} catch (e) { console.log("FAIL", e.message.slice(0, 1500)); process.exitCode = 1; }
if (skipped.length) console.log(`NOT CHECKED\n${skipped.join("\n")}`);
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
