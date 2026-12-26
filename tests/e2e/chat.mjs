// Two people in one workspace use channels, threads and direct messages. Usage: node tests/e2e/chat.mjs [screenshot folder]
import { mkdirSync } from "node:fs";
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const shot = process.argv[2];
if (shot) mkdirSync(shot, { recursive: true });
const DB = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" }; // emulator-only: skips the rules
const value = (v) => (typeof v === "string" ? { stringValue: v } : typeof v === "number" ? { integerValue: String(v) } : v === null ? { nullValue: null }
  : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(value) } } : { mapValue: { fields: fields(v) } });
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, value(v)]));
const seed = async (path, data) => {
  const r = await fetch(`${DB}/${path}`, { method: "PATCH", headers: OWNER, body: JSON.stringify({ fields: fields(data) }) });
  if (!r.ok) throw new Error(`Seeding ${path} failed: ${await r.text()}`);
};

const { browser, person, problems } = await launch();
const t0 = Date.now();
const step = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
let asha, ben;
const pic = (page, name) => (shot ? page.screenshot({ path: `${shot}/${name}.png` }) : null);
const check = (ok, what) => { if (!ok) throw new Error(`Expected: ${what}`); step(`ok ${what}`); };
const say = async (page, box, text) => { await page.getByRole("textbox", { name: box }).fill(text); await page.keyboard.press("Enter"); };
const row = (page, text) => page.getByRole("article").filter({ hasText: text });
const option = async (page, text, item) => { await row(page, text).first().hover(); await row(page, text).first().getByRole("button", { name: "Message options" }).click(); await page.getByRole("menuitem", { name: item }).click(); };
const gap = (page) => page.getByRole("log", { name: /^Messages in/ }).evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight));

try {
  const id = stamp();
  const benMail = `ben.${id}@example.com`;
  asha = await person("Asha Rao", `asha.${id}@example.com`);
  ben = await person("Ben Okafor", benMail);
  const wid = await newWorkspace(asha, "Harbor Lane");
  const owner = (await (await fetch(`${DB}/workspaces/${wid}`, { headers: OWNER })).json()).fields.ownerId.stringValue; // only an admin's invitation counts
  await seed(`workspaces/${wid}/invites/${benMail}`, { email: benMail, role: "member", workspaceId: wid, workspaceName: "Harbor Lane", invitedBy: owner, invitedByName: "Asha Rao", createdAt: new Date() });
  await ben.signIn("/start");
  await ben.getByRole("button", { name: "Join workspace" }).click();
  await ben.waitForURL(/\/today/);
  step("two people in the workspace");

  // No conversation in the address: the latest one opens.
  await asha.goto(`${BASE}/w/${wid}/chat`);
  await asha.waitForURL(/\/chat\/\w+$/);
  const general = asha.url().split("/").pop();
  await asha.getByText("No messages yet").waitFor();
  await pic(asha, "empty");

  // Fast sends keep their order.
  await asha.getByRole("textbox", { name: "Message #general" }).waitFor();
  for (const n of [1, 2, 3, 4, 5]) await say(asha, "Message #general", `Quick note ${n}`);
  await row(asha, "Quick note 5").waitFor();
  const order = await asha.getByRole("article").filter({ hasText: "Quick note" }).allTextContents();
  check(order.map((t) => t.match(/Quick note (\d)/)[1]).join("") === "12345", "five quick messages stay in order");

  // Reading without joining, then joining.
  await ben.goto(`${BASE}/w/${wid}/chat`);
  await ben.waitForURL(new RegExp(general));
  await row(ben, "Quick note 5").waitFor();
  await pic(ben, "not-joined");
  await ben.getByRole("button", { name: "Channel options" }).click(); // joining the workspace put Ben in #general
  await ben.getByRole("menuitem", { name: "Leave channel" }).click();
  await ben.getByRole("button", { name: "Join channel" }).click();
  await say(ben, "Message #general", "Morning! The **October plan** is at https://example.com/plan");
  await row(asha, "October plan").getByRole("link").waitFor();
  step("ok joined and message arrived live");

  // Mention, reaction, thread.
  await asha.getByRole("textbox", { name: "Message #general" }).pressSequentially("Thanks @Ben");
  await asha.getByRole("option", { name: /Ben Okafor/ }).waitFor();
  await asha.keyboard.press("Enter");
  await asha.keyboard.type("please check the dates");
  await asha.getByRole("button", { name: "Insert emoji" }).click();
  await asha.getByRole("button", { name: "Insert 🎉" }).click();
  await asha.waitForFunction(() => document.activeElement?.tagName === "TEXTAREA");
  await asha.getByRole("button", { name: "Send" }).click();
  await row(ben, "please check the dates").getByText("@Ben Okafor").waitFor();
  check((await row(ben, "please check the dates").textContent()).includes("🎉"), "mention chip and inserted emoji show for the other person");
  await row(ben, "please check").hover();
  await row(ben, "please check").getByRole("button", { name: "Add reaction" }).click();
  await ben.getByRole("button", { name: "React with ❤️" }).click();
  await row(asha, "please check").getByRole("button", { name: /^❤️ 1/ }).click();
  await row(ben, "please check").getByRole("button", { name: /^❤️ 2/ }).waitFor();
  step("ok reactions from two people");
  await row(ben, "please check").hover();
  await row(ben, "please check").getByRole("button", { name: "Reply in thread" }).click();
  await say(ben, "Reply in thread", "Dates look right to me");
  await row(asha, "please check").getByRole("button", { name: /1 reply/ }).click();
  await say(asha, "Reply in thread", "Great, booking the room");
  const thread = ben.getByRole("region", { name: "Thread" });
  await thread.getByText("Great, booking the room").waitFor();
  await thread.getByText("2 replies").waitFor();
  await pic(asha, "thread");
  const threadUrl = asha.url();
  await option(asha, "Great, booking", "Delete");
  await asha.getByRole("button", { name: "Delete message" }).click();
  await thread.getByText("1 reply").waitFor();
  step("ok thread, live replies and reply deletion");
  await asha.getByRole("button", { name: "Close thread" }).click();
  await ben.getByRole("button", { name: "Close thread" }).click();

  // Edit, delete, task from message.
  await option(asha, "Quick note 2", "Edit");
  await asha.getByRole("textbox", { name: "Edit message" }).fill("Quick note 2, corrected");
  await asha.keyboard.press("Enter");
  await row(ben, "corrected").getByText("Edited").waitFor();
  await option(asha, "Quick note 4", "Delete");
  await asha.getByRole("button", { name: "Delete message" }).click();
  await row(ben, "Quick note 4").waitFor({ state: "detached" });
  await option(ben, "Quick note 1", "Create task");
  check((await ben.getByRole("textbox", { name: "Task title" }).inputValue()) === "Quick note 1", "a task starts with the message as its title");
  await ben.keyboard.press("Escape");
  await row(ben, "Quick note 1").first().hover();
  await row(ben, "Quick note 1").getByRole("button", { name: "Message options" }).click();
  check(await ben.getByRole("menuitem", { name: "Delete" }).count() === 0, "no delete option on someone else's message");
  await pic(ben, "message-menu");
  await ben.keyboard.press("Escape");

  // Private channel with members, seen only by them.
  await asha.getByRole("button", { name: "New channel" }).click();
  await asha.getByLabel("Name").fill("Launch Team");
  await asha.getByRole("textbox", { name: "Topic (optional)" }).fill("Dates and assets for the spring launch");
  await asha.getByRole("switch", { name: "Private channel" }).click();
  await pic(asha, "new-channel");
  await asha.getByRole("button", { name: "Create channel" }).click();
  await asha.getByRole("textbox", { name: "Message #launch-team" }).waitFor();
  const secret = asha.url().split("/").pop();
  check(await ben.getByRole("link", { name: /launch-team/ }).count() === 0, "a private channel is hidden from others");
  await asha.getByRole("button", { name: "Members: 1" }).click();
  await asha.getByRole("button", { name: "Add Ben Okafor" }).click();
  await asha.getByRole("button", { name: "Remove Ben Okafor" }).waitFor();
  await pic(asha, "members");
  await asha.keyboard.press("Escape");
  await ben.getByRole("link", { name: /launch-team/ }).click();
  await ben.getByText("No messages yet").waitFor();
  await ben.getByRole("link", { name: /general/ }).click();
  await ben.waitForURL(new RegExp(general));
  await say(asha, "Message #launch-team", "Assets are in the shared folder");
  await ben.getByRole("link", { name: /launch-team.*new messages/ }).waitFor();
  await pic(ben, "unread");
  await ben.getByRole("link", { name: /launch-team/ }).click();
  await row(ben, "Assets are in").waitFor();
  await ben.getByText("New messages", { exact: true }).filter({ visible: true }).waitFor();
  await pic(ben, "new-line");
  await ben.getByRole("link", { name: /general/ }).click();
  await ben.waitForTimeout(500);
  check(await ben.getByRole("link", { name: /launch-team.*new messages/ }).count() === 0, "opening the channel clears the unread mark");
  await asha.getByRole("button", { name: "Channel options" }).click();
  await asha.getByRole("menuitem", { name: "Edit name" }).click();
  await asha.getByRole("textbox", { name: "Name" }).fill("spring-launch");
  await asha.getByRole("button", { name: "Save" }).click();
  await ben.getByRole("link", { name: /spring-launch/ }).waitFor();

  // Direct message from ?dm=, no duplicate when both open it.
  await asha.getByRole("button", { name: "New message" }).click();
  await asha.getByRole("button", { name: /Ben Okafor/ }).click();
  await asha.waitForURL(/\/chat\/dm_/);
  await say(asha, "Message Ben Okafor", "Are you free at 3?");
  await ben.getByRole("link", { name: /Asha Rao.*new messages/ }).waitFor();
  const ashaUid = await asha.evaluate(() => new Promise((ok) => { const r = indexedDB.open("firebaseLocalStorageDb"); r.onsuccess = () => { const q = r.result.transaction("firebaseLocalStorage").objectStore("firebaseLocalStorage").getAll(); q.onsuccess = () => ok(q.result[0].value.uid); }; }));
  await ben.goto(`${BASE}/w/${wid}/chat?dm=${ashaUid}`);
  await ben.waitForURL(/\/chat\/dm_/);
  await row(ben, "free at 3").waitFor();
  check(ben.url() === asha.url(), "both people land in the same direct message");
  await pic(ben, "dm");

  // Long history: seeded, including a post from the planner.
  const old = Date.now() - 3 * 86_400_000;
  await Promise.all(Array.from({ length: 150 }, (_, i) => seed(`workspaces/${wid}/channels/${secret}/messages/old${String(i).padStart(3, "0")}`, {
    authorId: ashaUid, text: i === 149 ? "The spring sale starts today" : `Archive line ${i}`, mentions: [], reactions: {}, replyCount: 0, lastReplyAt: null, postId: i === 149 ? "seeded" : null, createdAt: new Date(old + i * 7 * 60_000), editedAt: null,
  })));
  await asha.goto(`${BASE}/w/${wid}/chat/${secret}`);
  await row(asha, "spring sale").getByText("From the post planner").waitFor();
  await asha.waitForTimeout(300);
  check((await gap(asha)) < 5, "a conversation opens at the newest message");
  await pic(asha, "history");
  const log = asha.getByRole("log", { name: /^Messages in/ });
  check(await asha.getByText("Archive line 40", { exact: true }).count() === 0, "only the newest 100 load");
  await log.evaluate((el) => { el.scrollTop = 0; });
  await asha.getByRole("button", { name: "Jump to latest" }).waitFor();
  const top = () => log.evaluate((el) => { const r = [...el.querySelectorAll("[data-mid]")].find((x) => x.textContent.includes("Archive line 60")); return Math.round(r.getBoundingClientRect().top); });
  await log.evaluate((el) => { el.scrollTop = 200; });
  await asha.waitForTimeout(150);
  const before = await top();
  await asha.getByRole("button", { name: "Load earlier" }).evaluate((b) => b.click());
  await asha.getByText("Archive line 0", { exact: true }).waitFor();
  await asha.waitForTimeout(200);
  check(Math.abs((await top()) - before) < 3, "loading earlier messages keeps the reading position");
  await ben.goto(`${BASE}/w/${wid}/chat/${secret}`);
  await say(ben, "Message #spring-launch", "Something new at the bottom");
  await asha.getByRole("button", { name: "New messages" }).waitFor();
  check(Math.abs((await top()) - before) < 3, "a new message does not move someone reading back");
  await pic(asha, "reading-back");
  await asha.getByRole("button", { name: "New messages" }).click();
  await asha.waitForTimeout(150);
  check((await gap(asha)) < 5, "the button goes to the newest message");
  await say(ben, "Message #spring-launch", "And one more");
  await row(asha, "And one more").waitFor();
  await asha.waitForTimeout(150);
  check((await gap(asha)) < 5, "the view follows new messages when already at the bottom");

  // Phone.
  const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, storageState: await asha.context().storageState({ indexedDB: true }) });
  const small = await phone.newPage();
  small.on("console", (m) => m.type() === "error" && problems.push(`[phone] ${m.text().slice(0, 400)}`));
  await small.goto(`${BASE}/w/${wid}/chat`);
  await small.getByRole("link", { name: /general/ }).waitFor();
  await pic(small, "phone-list");
  await small.getByRole("link", { name: /general/ }).tap();
  await row(small, "please check").waitFor();
  await small.waitForTimeout(300);
  await pic(small, "phone-conversation");
  await row(small, "please check").getByRole("button", { name: "Message options" }).tap();
  await small.getByRole("menuitem", { name: "Reply in thread" }).waitFor();
  await pic(small, "phone-menu");
  await small.getByRole("menuitem", { name: "Reply in thread" }).tap();
  await small.getByRole("region", { name: "Thread" }).getByText("Dates look right").waitFor();
  await pic(small, "phone-thread");
  await small.getByRole("button", { name: "Close thread" }).tap();
  await small.getByRole("link", { name: "All conversations" }).tap();
  await small.getByRole("button", { name: "Browse channels" }).waitFor();
  check(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing overflows sideways on a phone");
  await phone.close();

  // A thread link opens its thread. Leaving and deleting.
  await asha.goto(threadUrl);
  await asha.getByRole("region", { name: "Thread" }).getByText("Dates look right").waitFor();
  await ben.getByRole("button", { name: "Channel options" }).click();
  await ben.getByRole("menuitem", { name: "Leave channel" }).click();
  await ben.getByRole("button", { name: "Leave channel" }).click();
  await ben.waitForURL((u) => !u.pathname.endsWith(secret));
  await ben.getByRole("link", { name: /spring-launch/ }).waitFor({ state: "detached" });
  await asha.goto(`${BASE}/w/${wid}/chat/${secret}`);
  await asha.getByRole("button", { name: "Channel options" }).click();
  await asha.getByRole("menuitem", { name: "Delete channel" }).click();
  await asha.getByRole("button", { name: "Delete channel" }).click();
  await asha.waitForURL((u) => !u.pathname.endsWith(secret));
  await asha.getByRole("link", { name: /spring-launch/ }).waitFor({ state: "detached" });
  await asha.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await asha.getByRole("log").waitFor();
  await asha.waitForTimeout(400);
  await pic(asha, "dark");
  step("OK");
} catch (e) {
  console.log("FAIL", e.stack.slice(0, 1800)); process.exitCode = 1;
  if (asha) await pic(asha, "fail-asha"); if (ben) await pic(ben, "fail-ben");
}
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
