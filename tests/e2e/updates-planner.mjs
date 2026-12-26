// Daily updates and the post planner with two people. Usage: node tests/e2e/updates-planner.mjs [screenshot folder] [updates|planner]
import { mkdirSync } from "node:fs";
import { addDays, addMonths, format } from "date-fns";
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const [shot, only] = process.argv.slice(2);
if (shot) mkdirSync(shot, { recursive: true });
const DB = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" }; // emulator-only: skips the rules
const value = (v) => (typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? { integerValue: String(v) } : v === null ? { nullValue: null }
  : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(value) } } : { mapValue: { fields: fields(v) } });
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, value(v)]));
const api = async (path, init) => {
  const r = await fetch(`${DB}/${path}`, { headers: OWNER, ...init });
  if (!r.ok) throw new Error(`${path}: ${await r.text()}`);
  return r.json();
};
const seed = (path, data) => api(path, { method: "PATCH", body: JSON.stringify({ fields: fields(data) }) });
const ids = async (path) => (await api(path)).documents.map((d) => d.name.split("/").pop());

const { browser, person, problems } = await launch();
const t0 = Date.now();
const step = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
const check = (ok, what) => { if (!ok) throw new Error(`Expected: ${what}`); step(`ok ${what}`); };
const pic = (page, name) => (shot ? page.screenshot({ path: `${shot}/${name}.png` }) : null);
const day = (n) => format(addDays(new Date(), n), "yyyy-MM-dd");
const HOUR = 3_600_000;
let asha, ben, wid, A, B, listId, spaceId;

async function updates() {
  const W = `workspaces/${wid}`;
  const task = (id, title, x) => seed(`${W}/tasks/${id}`, {
    listId, spaceId, parentId: null, title, description: "", statusId: "todo", priority: null, assigneeIds: [A], tags: [], startDate: null, dueDate: null, estimateMinutes: null,
    checklist: [], links: [], blockedBy: [], order: 1, commentCount: 0, createdBy: A, createdAt: new Date(), updatedAt: new Date(), completedAt: null, ...x });
  const update = (who, n, x) => seed(`${W}/updates/${day(n)}_${who}`, { day: day(n), authorId: who, done: "- Tidied the backlog", today: "- Client call", blockers: "", mood: "good", taskIds: [], reactions: {}, createdAt: addDays(new Date(), n), updatedAt: addDays(new Date(), n), ...x });
  await Promise.all([
    task("t-done", "Send invoice batch", { statusId: "done", completedAt: Date.now() - HOUR }),
    task("t-old", "Archive old designs", { statusId: "done", completedAt: Date.now() - 9 * 24 * HOUR }),
    task("t-due", "Write launch brief", { dueDate: day(0) }), task("t-late", "Fix the price list", { dueDate: day(-2) }),
    task("t-doing", "Record product tour", { statusId: "doing" }), task("t-later", "Plan spring shoot", { dueDate: day(9) }),
    task("t-ben", "Review contract", { assigneeIds: [B], dueDate: day(0) }),
    ...[-1, -2, -3, -4, -5, -6].map((n) => update(A, n, n === -1 ? { today: "- Finish the *homepage* copy" } : {})),
    update(B, -1, { blockers: "Waiting for the logo files" }), update(B, -2, { blockers: "Waiting for the logo files" }), update(B, -3, { blockers: "None" }),
  ]);
  await asha.goto(`${BASE}/w/${wid}/updates`);
  const form = asha.getByRole("region", { name: "My update" });
  await form.getByRole("button", { name: "Add Send invoice batch" }).waitFor();
  check(!(await form.getByRole("button", { name: "Add Archive old designs" }).count()), "work finished before my last update is not suggested");
  check(!(await form.getByRole("button", { name: /Plan spring shoot|Review contract/ }).count()), "later tasks and other people's tasks are not suggested");
  await pic(asha, "updates-form");
  await form.getByRole("button", { name: "Post update" }).click();
  await form.getByText("Write something in Done").waitFor();
  await form.getByRole("button", { name: "Add Send invoice batch" }).click();
  await form.getByRole("button", { name: "Carry over" }).click();
  await form.getByRole("button", { name: "Add all 3" }).click();
  await form.getByLabel("Blockers").fill("Need the **final prices** from Ben");
  await form.getByRole("button", { name: "Good", exact: true }).click();
  await asha.reload();
  check((await form.getByLabel("Done").inputValue()) === "- Send invoice batch", "the draft survives a reload");
  check((await form.getByLabel("Today").inputValue()).startsWith("- Finish the *homepage* copy\n- "), "yesterday's plan was carried over with the suggestions after it");
  await pic(asha, "updates-draft");
  await form.getByRole("button", { name: "Post update" }).click();
  const mine = asha.getByRole("article", { name: "Update from Asha Rao" });
  await mine.waitFor();
  check((await mine.getByRole("list", { name: "Linked tasks" }).getByRole("button").count()) === 4, "four tasks are linked");

  await mine.getByRole("button", { name: "Edit your update" }).click();
  await form.getByLabel("Done").fill("- Send invoice batch\n- Called the printer");
  await form.getByRole("button", { name: "Save changes" }).click();
  await mine.getByText("Called the printer").waitFor();
  step("ok update edited");

  // Ben sees it, reacts, and is asked for his own.
  await ben.goto(`${BASE}/w/${wid}/updates`);
  const hers = ben.getByRole("article", { name: "Update from Asha Rao" });
  await hers.getByRole("button", { name: "Add a reaction" }).click();
  await ben.getByRole("button", { name: "React with 🎉" }).click();
  await mine.getByRole("button", { name: /from Ben Okafor/ }).waitFor();
  step("ok reaction arrives live");
  await asha.getByRole("button", { name: "Nudge Ben Okafor" }).click();
  await asha.getByText("Asked", { exact: true }).waitFor();
  await ben.getByRole("link", { name: /^Inbox.*1/ }).waitFor();
  await ben.goto(`${BASE}/w/${wid}/inbox`);
  await ben.getByText("Asha Rao asked for your update").first().waitFor();
  step("ok nudge reached the inbox");
  await ben.goto(`${BASE}/w/${wid}/updates`);
  await ben.getByRole("button", { name: /^Still blocked/ }).click();
  await ben.getByRole("button", { name: "Post update" }).click();
  await asha.getByRole("article", { name: "Update from Ben Okafor" }).getByText("Waiting for the logo files").waitFor();
  await asha.getByText("Everyone has posted").waitFor();
  await pic(asha, "updates-feed");

  await mine.getByRole("button", { name: "Share" }).click();
  await asha.getByRole("menuitem", { name: "general" }).click();
  await asha.getByText("Shared in #general").waitFor();
  const cid = (await ids(`${W}/channels`))[0];
  const said = (await api(`${W}/channels/${cid}/messages`)).documents.map((d) => d.fields.text.stringValue);
  check(said.length === 1 && said[0].includes("Called the printer"), "one copy landed in #general");

  await mine.getByRole("button", { name: /^Write launch brief/ }).click();
  check(new URL(asha.url()).searchParams.get("task") === "t-due", "a linked task opens in the task panel");
  await asha.goto(`${BASE}/w/${wid}/updates?view=history`);
  const rowOf = (n) => asha.getByRole("row").filter({ hasText: n });
  await rowOf("Asha Rao").getByText("7 days").waitFor();
  await rowOf("Ben Okafor").getByText("4 days").waitFor();
  step("ok streaks");
  await pic(asha, "updates-history");
  await asha.getByLabel("Person").selectOption({ label: "Ben Okafor" });
  check((await asha.getByRole("article").count()) === 4, "one person's two weeks are listed");
  await pic(asha, "updates-person");
  await rowOf("Ben Okafor").getByRole("button").first().click();
  await asha.getByRole("region", { name: "My update" }).or(mine).first().waitFor();
  check(new URL(asha.url()).searchParams.get("day") === day(-3), "a cell opens that day");
  await asha.goto(`${BASE}/w/${wid}/updates?view=blockers`);
  await asha.getByText(/^Blocked since .* 2 days ago$/).waitFor();
  await pic(asha, "updates-blockers");
  await asha.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await pic(asha, "updates-dark");
  await asha.goto(`${BASE}/w/${wid}/updates?day=${day(3)}`);
  await asha.getByText(/has not started$/).waitFor();
  await asha.getByRole("button", { name: "Go to today" }).click();
  await asha.setViewportSize({ width: 390, height: 844 });
  await mine.waitFor();
  await pic(asha, "updates-phone");
  await asha.getByRole("button", { name: "History" }).click();
  await rowOf("Asha Rao").waitFor();
  await pic(asha, "updates-history-phone");
  check(await asha.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling on a phone");
  await asha.setViewportSize({ width: 1360, height: 850 });
}

async function planner() {
  const W = `workspaces/${wid}`;
  const cid = (await ids(`${W}/channels`))[0];
  await seed(`${W}/channels/ben-only`, { type: "channel", name: "ben-only", topic: "", private: true, memberIds: [B], createdBy: B, createdAt: new Date(), lastMessageAt: null, lastMessageBy: null });
  const post = (id, x) => seed(`${W}/posts/${id}`, { title: id, body: "", platforms: [], status: "draft", scheduledAt: null, publishedAt: null, remindedAt: null, channelId: null, ownerId: A, mediaUrl: "", createdBy: A, createdAt: new Date(), updatedAt: new Date(), ...x });
  await Promise.all([
    post("p-ready", { title: "Winter sale teaser", body: "Doors open **Friday**.", platforms: ["instagram", "team"], status: "scheduled", scheduledAt: Date.now() - HOUR, channelId: cid }),
    post("p-idea", { title: "Meet the studio series", status: "idea", ownerId: B }),
    post("p-old", { title: "Hiring a designer", platforms: ["linkedin"], status: "published", publishedAt: Date.now() - 26 * HOUR }),
  ]);
  await asha.goto(`${BASE}/w/${wid}/planner`);
  await asha.getByRole("region", { name: "Waiting for someone" }).getByText("Winter sale teaser").waitFor();

  await asha.getByRole("button", { name: "New post" }).first().click();
  const box = asha.getByRole("dialog", { name: "New post" });
  await box.getByRole("button", { name: "Scheduled" }).click();
  await box.getByRole("button", { name: "Schedule post" }).click();
  for (const t of ["Give the post a title.", "Pick at least one place to post.", "Pick a date and time."]) await box.getByText(t).waitFor();
  await box.getByLabel("Title").fill("Friday round-up");
  await box.getByLabel("Team channel").check();
  await box.getByText("Pick the channel this goes to.").waitFor();
  check(!(await box.getByLabel("Channel", { exact: true }).locator("option").allTextContents()).some((o) => o.includes("ben-only")), "private channels I am not in are not offered");
  await box.getByLabel("Channel", { exact: true }).selectOption({ label: "#general" });
  await box.getByText(/posts this in #general by itself/).waitFor();
  await box.getByLabel("X", { exact: true }).check();
  await box.getByText(/can’t post to X/).waitFor();
  await box.getByLabel("Text").fill(`${"a".repeat(250)} https://example.com/a/very/long/link/that/x/shortens 🎉🎉`);
  await box.getByText("X 279 / 280").waitFor();
  step("ok X length counts links as 23 and emoji as 2");
  await pic(asha, "planner-editor");
  await box.getByLabel("X", { exact: true }).uncheck();
  await box.getByLabel("Text").fill("What we shipped this week.");
  await box.getByLabel("Link to an image").fill("javascript:alert(1)");
  await box.getByText(/^Use a full link/).waitFor();
  await box.getByLabel("Link to an image").fill("");
  await box.getByLabel("Date").fill(day(-1));
  await box.getByText("That time has passed. Pick a later one.").waitFor();
  const when = format(addMonths(new Date(), 1), "yyyy-MM-15");
  await box.getByLabel("Date").fill(when);
  await box.getByLabel("Time").fill("16:30");
  await box.getByRole("button", { name: "Schedule post" }).click();
  await box.waitFor({ state: "detached" });

  await asha.getByRole("button", { name: "Next month" }).click();
  const cell = (d) => asha.locator(`[data-day="${d}"]`);
  const chip = asha.getByRole("button", { name: /^Friday round-up/ }).first();
  await cell(when).getByRole("button", { name: /^Friday round-up/ }).waitFor();
  const drag = async (from, to) => {
    await from.scrollIntoViewIfNeeded();
    const a = await from.boundingBox();
    await asha.mouse.move(a.x + 20, a.y + 8); await asha.mouse.down(); await asha.mouse.move(a.x + 34, a.y + 14, { steps: 3 });
    const b = await to.boundingBox();
    await asha.mouse.move(b.x + b.width / 2, b.y + 70, { steps: 8 }); await asha.mouse.up();
  };
  const next = when.replace(/15$/, "20");
  await drag(chip, cell(next));
  await cell(next).getByRole("button", { name: /^Friday round-up.*4:30 PM/ }).waitFor();
  check(!asha.url().includes("post="), "dragging moves the post, keeps 4:30 PM and does not open it");
  await drag(asha.getByRole("button", { name: /^Meet the studio series/ }), cell(when));
  await cell(when).getByRole("button", { name: /^Meet the studio series.*9:00 AM/ }).waitFor();
  step("ok an undated idea was dropped on a day");
  await pic(asha, "planner-month");

  // Board: an incomplete idea dropped on Scheduled asks for what is missing.
  await asha.getByRole("button", { name: "Board" }).click();
  await asha.getByRole("region", { name: "Idea" }).waitFor();
  await drag(asha.getByRole("button", { name: /^Meet the studio series/ }), asha.getByRole("region", { name: "Scheduled" }));
  const edit = asha.getByRole("dialog", { name: "Edit post" });
  await edit.getByText("Pick at least one place to post.").waitFor();
  await edit.getByRole("button", { name: "Close" }).click();
  await asha.getByRole("button", { name: "Discard changes" }).click();
  await edit.waitFor({ state: "detached" });
  await drag(asha.getByRole("button", { name: /^Meet the studio series/ }), asha.getByRole("region", { name: "Draft" }));
  await asha.getByRole("region", { name: "Draft" }).getByRole("button", { name: /^Meet the studio series/ }).waitFor();
  step("ok board status change");
  await pic(asha, "planner-board");

  // The post waiting to be posted by hand.
  await asha.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await asha.goto(`${BASE}/w/${wid}/planner?view=list&post=p-ready`);
  await edit.getByText("Ready to post.").waitFor();
  await pic(asha, "planner-ready");
  await edit.getByRole("button", { name: "Copy text" }).click();
  await asha.getByText("Text copied").waitFor();
  check((await asha.evaluate(() => navigator.clipboard.readText())) === "Doors open **Friday**.", "Copy text copies the body");
  await edit.getByRole("button", { name: "Mark as published" }).click();
  await asha.getByText("Published in #general").waitFor();
  const sent = (await api(`${W}/channels/${cid}/messages`)).documents.filter((d) => d.fields.postId?.stringValue === "p-ready");
  check(sent.length === 1, "marking it published put one message in the channel");
  await pic(asha, "planner-list");

  await asha.getByRole("button", { name: /Hiring a designer/ }).click();
  await asha.getByRole("button", { name: "Duplicate" }).click();
  check((await edit.getByLabel("Title").inputValue()) === "Hiring a designer (copy)", "a duplicate opens as a draft");
  await edit.getByRole("button", { name: "Delete post" }).click();
  await asha.getByRole("dialog", { name: "Delete this post?" }).getByRole("button", { name: "Delete post" }).click();
  await asha.getByText("Post deleted").waitFor();
  check(!(await asha.getByRole("button", { name: /\(copy\)/ }).count()), "the duplicate was deleted after confirming");
  // A hot reload while someone edits the code resets page state, so choose again if that happened.
  const byBen = () => asha.getByLabel("Owner").selectOption({ label: "Ben Okafor" }).then(() => asha.getByRole("button", { name: /Friday round-up/ }).waitFor({ state: "detached", timeout: 3000 }));
  await byBen().catch(byBen);
  check((await asha.locator("main li button").count()) === 1, "the owner filter leaves one post");
  await asha.getByRole("button", { name: "Clear filters" }).click();
  await asha.getByRole("button", { name: "Week" }).click();
  await asha.getByRole("button", { name: "Next week" }).waitFor();
  await pic(asha, "planner-week");

  // Leaving the page with the editor open must not leave it behind.
  await asha.goto(`${BASE}/w/${wid}/planner?post=p-idea`);
  await edit.waitFor();
  await asha.keyboard.press("Control+k");
  await asha.locator("input[role=combobox]").fill("general");
  await asha.getByRole("option", { name: /general Channel/ }).click();
  await asha.waitForURL(/\/chat\//);
  await asha.waitForTimeout(600);
  check(!(await edit.isVisible()), "the editor is gone after leaving the page");
  await asha.goto(`${BASE}/w/${wid}/planner?post=nope`);
  await asha.getByRole("dialog", { name: "Post not found" }).getByRole("button", { name: "Back to the planner" }).click();

  await asha.setViewportSize({ width: 390, height: 844 });
  await asha.getByRole("button", { name: "Next month" }).click();
  await asha.getByRole("button", { name: /^\w+ 20 .*1 post$/ }).click();
  await asha.getByRole("button", { name: /^Friday round-up/ }).filter({ visible: true }).waitFor();
  await pic(asha, "planner-phone");
  await asha.getByRole("button", { name: /^Friday round-up/ }).filter({ visible: true }).click();
  await edit.waitFor();
  await asha.waitForTimeout(300);
  await pic(asha, "planner-editor-phone");
  check(await asha.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling on a phone");
}

try {
  const id = stamp();
  const mail = `ben.${id}@example.com`;
  asha = await person("Asha Rao", `asha.${id}@example.com`);
  ben = await person("Ben Okafor", mail);
  wid = await newWorkspace(asha, "Harbor Lane");
  A = (await api(`workspaces/${wid}`)).fields.ownerId.stringValue;
  await seed(`workspaces/${wid}/invites/${mail}`, { email: mail, role: "member", workspaceId: wid, workspaceName: "Harbor Lane", invitedBy: A, invitedByName: "Asha Rao", createdAt: new Date() });
  await ben.signIn("/start");
  await ben.getByRole("button", { name: "Join workspace" }).click();
  await ben.waitForURL(/\/today/);
  const ws = (await api(`workspaces/${wid}`)).fields;
  B = ws.memberIds.arrayValue.values.map((v) => v.stringValue).find((u) => u !== A);
  const list = (await api(`workspaces/${wid}/lists`)).documents[0];
  listId = list.name.split("/").pop();
  spaceId = list.fields.spaceId.stringValue;
  step("two people in the workspace");
  if (only !== "planner") await updates();
  if (only !== "updates") await planner();
  console.log("OK", wid);
} catch (e) {
  console.log("FAIL", e.message.slice(0, 1500));
  if (asha) await pic(asha, "fail");
  process.exitCode = 1;
}
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
