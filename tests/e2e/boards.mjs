// Dashboards and whiteboards, in parts. Each part makes its own workspace.
// Usage: node tests/e2e/boards.mjs [screenshot folder] dash|board|hands|team|many
import { mkdirSync, readFileSync } from "node:fs";
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const [shot, only = "dash"] = process.argv.slice(2);
if (shot) mkdirSync(shot, { recursive: true });
const ROOT = "projects/demo-gmupdates/databases/(default)/documents";
const API = `http://127.0.0.1:8080/v1/${ROOT}`;
const OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" }; // emulator-only: skips the rules
const enc = (v) => v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === "object" ? { mapValue: { fields: fields(v) } }
  : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const seed = async (rows) => {
  const r = await fetch(`${API}:commit`, { method: "POST", headers: OWNER, body: JSON.stringify({ writes: rows.map(([path, data]) => ({ update: { name: `${ROOT}/${path}`, fields: fields(data) } })) }) });
  if (!r.ok) throw new Error(await r.text());
};
const list = async (path) => {
  const out = [];
  let token = "";
  do {
    const r = await (await fetch(`${API}/${path}?pageSize=300&pageToken=${encodeURIComponent(token)}`, { headers: OWNER })).json();
    out.push(...(r.documents ?? []).map((d) => ({ id: d.name.split("/").pop(), ...d.fields })));
    token = r.nextPageToken ?? "";
  } while (token);
  return out;
};
const val = (v) => v?.stringValue ?? Number(v?.doubleValue ?? v?.integerValue);
const t0 = Date.now();
const say = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s ${s}`);
const check = (ok, what) => { if (!ok) throw new Error(`Expected: ${what}`); say(what); };
const until = async (what, test) => { for (let i = 0; i < 50; i++) { if (await test()) return say(what); await new Promise((r) => setTimeout(r, 200)); } throw new Error(`Never became true: ${what}`); };
const id = stamp();
const { browser, person, problems } = await launch();
const pic = (page, name) => (shot ? page.screenshot({ path: `${shot}/${only}-${name}.png` }) : null);
const theme = (page, t) => page.evaluate((v) => { document.documentElement.dataset.theme = v; }, t);
const day = (n) => { const d = new Date(Date.now() + n * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const task = (o) => ({ parentId: null, title: "Task", description: "", statusId: "todo", priority: null, assigneeIds: [], tags: [], startDate: null, dueDate: null, estimateMinutes: null, checklist: [], links: [], blockedBy: [], order: 1, commentCount: 0, createdAt: Date.now(), updatedAt: Date.now(), completedAt: null, ...o });

async function start(name = "Northwind Studio") {
  const asha = await person("Asha Rao", `asha.${id}@example.com`);
  const wid = await newWorkspace(asha, name);
  const uid = val((await list(`workspaces/${wid}/members`))[0].id ? { stringValue: (await list(`workspaces/${wid}/members`))[0].id } : {});
  const [space] = await list(`workspaces/${wid}/spaces`);
  const [tl] = await list(`workspaces/${wid}/lists`);
  return { asha, wid, uid, spaceId: space?.id, listId: tl?.id, at: (p) => `${BASE}/w/${wid}/${p}`, db: (p) => `workspaces/${wid}/${p}` };
}
async function join(w, who, viewport) {
  const email = `${who.split(" ")[0].toLowerCase()}.${id}@example.com`;
  await seed([[w.db(`invites/${email}`), { email, role: "member", workspaceId: w.wid, workspaceName: "Northwind Studio", invitedBy: w.uid, invitedByName: "Asha Rao", createdAt: Date.now() }]]);
  const p = await person(who, email, viewport);
  await p.goto(`${BASE}/join/${w.wid}`);
  await p.getByLabel("Test name").fill(who);
  await p.getByLabel("Test email").fill(email);
  await p.getByRole("button", { name: "Sign in as test user" }).click();
  await p.getByRole("button", { name: "Join workspace" }).click();
  await p.waitForURL(/\/today/);
  return p;
}

async function dash() {
  const w = await start();
  const { asha, db, uid, spaceId, listId } = w;
  const at = { spaceId, listId, createdBy: uid };
  await seed([
    ...["Write launch brief", "Book the photo studio", "Edit teaser video", "Approve packaging proof", "Update the price list"].map((title, i) => [db(`tasks/open${i}`), task({ ...at, title, order: i, assigneeIds: i < 3 ? [uid] : [], estimateMinutes: 60 * (i + 1), dueDate: day(i * 2 - 3), statusId: i === 1 ? "doing" : "todo", priority: i ? "normal" : "urgent" })]),
    ...[0, 1, 3, 9, 16, 17].map((n, i) => [db(`tasks/done${i}`), task({ ...at, title: `Finished job ${i + 1}`, statusId: "done", assigneeIds: [uid], completedAt: Date.now() - n * 86_400_000 })]),
    [db("goals/g1"), { name: "Launch the winter range", description: "", ownerIds: [uid], startDate: null, dueDate: day(20), color: "#0B6E5A", archived: false, createdBy: uid, createdAt: Date.now(), targets: [{ id: "a", name: "Orders", kind: "number", start: 0, current: 30, target: 120, unit: "orders", listIds: [] }, { id: "b", name: "Tasks", kind: "tasks", start: 0, current: 0, target: 1, unit: "", listIds: [listId] }] }],
    [db(`updates/${day(0)}_${uid}`), { day: day(0), authorId: uid, done: "Sent the **brief** to the printer", today: "Photo studio", blockers: "Waiting for the logo file", mood: "good", taskIds: [], reactions: {}, createdAt: Date.now(), updatedAt: Date.now() }],
    [db("posts/p1"), { title: "Teaser goes live", body: "Soon", platforms: ["instagram"], status: "scheduled", scheduledAt: Date.now() + 2 * 86_400_000, publishedAt: null, remindedAt: null, channelId: null, ownerId: uid, mediaUrl: "", createdBy: uid, updatedBy: uid, createdAt: Date.now(), updatedAt: Date.now() }],
    [db("timeEntries/t1"), { userId: uid, taskId: "open0", note: "", day: day(0), startedAt: Date.now() - 7_200_000, endedAt: Date.now(), minutes: 95 }],
  ]);
  await asha.goto(w.at("dashboards"));
  await asha.getByText("No dashboards yet").waitFor();
  await asha.getByRole("button", { name: "New dashboard" }).first().click();
  await pic(asha, "new");
  await asha.getByRole("button", { name: "Create dashboard" }).click();
  await asha.waitForURL(/dashboards\/\w+/);
  const did = asha.url().split("/").pop();
  const stored = async () => { const d = (await list(db("dashboards"))).find((x) => x.id === did); return d.widgets.arrayValue.values.map((v) => v.mapValue.fields); };
  const cell = (title) => asha.getByRole("region", { name: title, exact: true });
  await cell("Open tasks").getByText("5", { exact: true }).waitFor();
  check((await cell("Overdue").innerText()).includes("2"), "numbers count the right tasks: 5 open, 2 overdue");
  await cell("Workload per person").getByText("Asha Rao").first().waitFor();
  await cell("Daily updates").getByText("Blocked: Waiting for the logo file").waitFor();
  await cell("Overdue").getByRole("button").click();
  await asha.getByRole("dialog", { name: "Overdue" }).getByText("Write launch brief").waitFor();
  await asha.keyboard.press("Escape");
  await cell("Finished over time").getByRole("button", { name: /as a table/ }).click();
  await cell("Finished over time").getByRole("columnheader", { name: "Week" }).waitFor();
  await cell("Finished over time").getByRole("button", { name: /as a chart/ }).click();
  say("drill-in list and table view work");
  await pic(asha, "team-light");

  await asha.getByRole("button", { name: "Edit", exact: true }).click();
  const add = async (kind, fill) => {
    await asha.getByRole("button", { name: "Add widget", exact: true }).click();
    await asha.getByRole("dialog", { name: "Add a widget" }).getByRole("button", { name: new RegExp(`^${kind}`) }).click();
    const d = asha.getByRole("dialog");
    if (fill) await fill(d);
    await d.getByRole("button", { name: "Add widget" }).click();
    await d.waitFor({ state: "detached" });
  };
  await add("Goals");
  await add("Upcoming posts");
  await add("Time tracked");
  await add("Tasks by status");
  await add("Note", async (d) => { await d.getByLabel("Title").fill("Reminders"); await d.getByLabel("Text").fill("## This week\n- [ ] Call the printer\n- [x] Pay the studio\n\nSee [the brief](https://example.com)"); });
  await until("all 13 widgets are saved", async () => (await stored()).length === 13);
  await cell("Goals").getByText("40%").waitFor(); // (25% of orders + 6 of 11 tasks) / 2
  await cell("Upcoming posts").getByText("Teaser goes live").waitFor();
  await cell("Time tracked").getByText("1.6h").first().waitFor();
  say("goals, posts, time, status and note widgets show their data");

  // Keyboard: move and resize.
  await asha.getByRole("button", { name: /^Move Overdue, number 2/ }).focus();
  await asha.keyboard.press("ArrowLeft");
  await until("arrow key moves a widget", async () => val((await stored())[0].title) === "Overdue");
  await until("the handle keeps the focus", async () => (await asha.evaluate(() => document.activeElement?.getAttribute("aria-label")))?.startsWith("Move Overdue, number 1"));
  await asha.getByRole("button", { name: /^Resize Overdue/ }).focus();
  await asha.keyboard.press("ArrowRight"); await asha.keyboard.press("ArrowDown");
  await until("arrow keys resize it", async () => { const x = (await stored())[0]; return val(x.w) === 4 && val(x.h) === 3; });
  await asha.keyboard.press("ArrowLeft"); await asha.keyboard.press("ArrowUp");
  await until("and back", async () => { const x = (await stored())[0]; return val(x.w) === 3 && val(x.h) === 2; });
  await pic(asha, "editing");
  // Mouse: drag the handle of the 4th number in front of the first, then a corner.
  const handle = await asha.getByRole("button", { name: /^Move Finished in 7 days/ }).boundingBox();
  const first = await asha.getByRole("region", { name: "Overdue", exact: true }).boundingBox();
  await asha.mouse.move(handle.x + handle.width / 2, handle.y + 10);
  await asha.mouse.down();
  await asha.mouse.move(handle.x - 60, handle.y + 20, { steps: 5 });
  await asha.mouse.move(first.x + 20, first.y + 40, { steps: 10 });
  await pic(asha, "dragging");
  await asha.mouse.up();
  await until("dragging puts a widget first", async () => val((await stored())[0].title) === "Finished in 7 days");
  const corner = await asha.getByRole("button", { name: /^Resize Workload/ }).boundingBox();
  const wide = val((await stored()).find((x) => val(x.title) === "Workload per person").w);
  await asha.mouse.move(corner.x + 14, corner.y + 14);
  await asha.mouse.down();
  await asha.mouse.move(corner.x + 14 + 190, corner.y + 14 + 85, { steps: 8 });
  await asha.mouse.up();
  await until("dragging a corner resizes", async () => { const x = (await stored()).find((v) => val(v.title) === "Workload per person"); return val(x.w) === wide + 2 && val(x.h) === 5; });

  // Settings, and a deleted reference.
  await asha.getByRole("button", { name: "Settings for Late tasks" }).click();
  await asha.getByLabel("Which tasks").selectOption("soon");
  await pic(asha, "settings");
  await asha.getByLabel("Title").fill("Coming up");
  await asha.getByRole("button", { name: "Save", exact: true }).click();
  await cell("Coming up").getByText("Approve packaging proof").waitFor();
  await seed([[db("dashboards/broken"), { name: "Old project", createdBy: uid, createdAt: Date.now(), widgets: [{ id: "a", type: "status", title: "Statuses", w: 6, h: 4, config: { spaceId: "gone" } }, { id: "b", type: "goals", title: "Goals", w: 6, h: 4, config: { goalIds: ["gone"] } }, { id: "c", type: "future", w: 1 }, { id: "d", type: "number", title: "Bad size", w: 99, h: "x", config: null }] }]]);
  await asha.getByRole("button", { name: "Done" }).click();
  await cell("Reminders").getByRole("checkbox", { name: "Call the printer" }).click();
  await until("ticking a box in a note saves", async () => val((await stored()).at(-1).config.mapValue.fields.text).includes("[x] Call"));

  // Two people change different widgets at the same time. The browser may log one 400 here: the late save is refused, then tried again.
  const ben = await join(w, "Ben Okafor");
  await ben.goto(w.at(`dashboards/${did}`));
  await ben.getByRole("button", { name: "Edit", exact: true }).click();
  await asha.getByRole("button", { name: "Edit", exact: true }).click();
  const rename = async (p, from, to) => { await p.getByRole("button", { name: `Settings for ${from}` }).click(); await p.getByLabel("Title").fill(to); };
  await rename(asha, "Reminders", "Asha’s note");
  await rename(ben, "Goals", "Ben’s goals");
  await Promise.all([asha, ben].map((p) => p.getByRole("button", { name: "Save", exact: true }).click()));
  await until("both simultaneous changes survive", async () => { const t = (await stored()).map((x) => val(x.title)); return t.includes("Asha’s note") && t.includes("Ben’s goals"); });
  await asha.getByRole("region", { name: "Ben’s goals" }).waitFor();
  await ben.context().close();

  await asha.getByRole("button", { name: "Done" }).click();
  await theme(asha, "dark"); await pic(asha, "team-dark");
  await asha.locator("main .overflow-y-auto").first().evaluate((e) => e.scrollTo(0, 900)); await pic(asha, "team-dark-2");
  await theme(asha, "light"); await pic(asha, "team-light-2");
  await asha.locator("main .overflow-y-auto").first().evaluate((e) => e.scrollTo(0, 9999)); await pic(asha, "team-light-3");
  await asha.setViewportSize({ width: 390, height: 844 }); await pic(asha, "phone-2");
  await asha.locator("main .overflow-y-auto").first().evaluate((e) => e.scrollTo(0, 0)); await pic(asha, "phone");
  check(await asha.evaluate(() => document.documentElement.scrollWidth <= 390 && [...document.querySelectorAll("main *")].every((e) => e.getBoundingClientRect().right <= 392 || e.closest(".sr-only,[aria-hidden]"))), "nothing sticks out at 390px");
  await asha.setViewportSize({ width: 1360, height: 850 });
  await asha.goto(w.at("dashboards/broken"));
  await cell("Statuses").getByText(/The space this used was deleted/).waitFor();
  await cell("Goals").getByText(/The goals this used were deleted/).waitFor();
  await cell("Bad size").waitFor();
  await pic(asha, "broken");
  say("missing references are explained, unknown widgets are skipped");

  await asha.goto(w.at("dashboards"));
  await asha.getByRole("button", { name: "Options for Team overview" }).click();
  await asha.getByRole("menuitem", { name: "Duplicate" }).click();
  await asha.getByRole("link", { name: /Team overview copy/ }).waitFor();
  await asha.getByRole("button", { name: "Options for Old project" }).click();
  await asha.getByRole("menuitem", { name: "Rename" }).click();
  await asha.getByRole("textbox", { name: "Name" }).fill("Older project"); await asha.keyboard.press("Enter");
  await asha.getByRole("link", { name: /Older project/ }).waitFor();
  await pic(asha, "list");
  await asha.getByRole("button", { name: "Options for Older project" }).click();
  await asha.getByRole("menuitem", { name: "Delete" }).click();
  await asha.getByRole("button", { name: "Delete dashboard" }).click();
  await asha.getByRole("link", { name: /Older project/ }).waitFor({ state: "detached" });
  say("duplicate, rename and delete");
}

const newBoard = async (page, w, name) => {
  await page.goto(w.at("whiteboards"));
  await page.getByRole("button", { name: "New whiteboard" }).first().click();
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByRole("button", { name: "Create whiteboard" }).click();
  await page.waitForURL(/whiteboards\/\w+/);
  await page.getByText("An empty board.").waitFor();
  return page.url().split("/").pop();
};
const drag = async (page, from, to, steps = 8) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps }); await page.mouse.up(); };

async function board() {
  const w = await start();
  const { asha, db, uid, spaceId, listId } = w;
  await seed([[db("tasks/t1"), task({ spaceId, listId, createdBy: uid, title: "Book the photo studio for the winter shoot", assigneeIds: [uid], dueDate: day(3) })]]);
  const bid = await newBoard(asha, w, "Launch ideas");
  const items = async () => (await list(db(`boards/${bid}/items`)));
  const of = async (type) => (await items()).filter((i) => val(i.type) === type);
  const box = asha.getByRole("textbox", { name: "Text" });
  const r = await asha.locator("[data-canvas]").boundingBox();
  const p = (x, y) => [r.x + x, r.y + y];

  await asha.locator("[data-canvas]").focus();
  await asha.keyboard.press("n");
  await asha.mouse.click(...p(250, 200));
  await box.fill("Teaser video first,\nthen the shop page");
  await asha.keyboard.press("Escape");
  await until("a sticky note is saved with its text", async () => val((await of("note"))[0]?.text)?.startsWith("Teaser video"));
  await asha.keyboard.press("r");
  await drag(asha, p(480, 140), p(680, 260));
  await box.fill("Shop page");
  await asha.mouse.click(...p(900, 600)); // clicking away finishes the text
  await asha.keyboard.press("o"); await drag(asha, p(480, 330), p(680, 450)); await box.fill("Print"); await asha.keyboard.press("Escape");
  await asha.keyboard.press("d"); await drag(asha, p(760, 130), p(940, 270)); await box.fill("Ready?"); await asha.keyboard.press("Escape");
  await asha.keyboard.press("t"); await asha.mouse.click(...p(170, 70)); await box.fill("Winter launch"); await asha.keyboard.press("Escape");
  await asha.getByRole("button", { name: "Text size" }).click(); await asha.getByRole("menuitem", { name: "Large" }).click();
  await asha.locator("[data-canvas]").focus();
  await asha.keyboard.press("p"); await asha.mouse.move(...p(180, 400)); await asha.mouse.down();
  for (let i = 0; i <= 30; i++) await asha.mouse.move(...p(180 + i * 6, 400 + Math.sin(i / 3) * 30));
  await asha.mouse.up();
  await asha.keyboard.press("a"); await drag(asha, p(300, 200), p(560, 200));
  await asha.keyboard.press("a"); await drag(asha, p(600, 200), p(840, 200));
  await until("shapes, text, pen and arrows are saved", async () => (await items()).length === 8);
  const note = (await of("note"))[0];
  const arrow = (await of("arrow")).find((a) => val(a.fromId) === note.id);
  check(arrow && !!val(arrow.toId), "the arrow is tied to both items");
  check((await of("pen"))[0].points.arrayValue.values.length < 62, "the pen stroke is simplified");

  // The arrow follows the note while it moves, and one undo brings the note back.
  const line = () => asha.locator(`[data-id="${arrow.id}"] path`).nth(1).getAttribute("d");
  const before = await line();
  await drag(asha, p(200, 170), p(200, 300));
  const after = await line();
  check(before !== after, "arrows follow the items they connect");
  await until("a move is saved once it ends", async () => val((await of("note"))[0].y) !== val(note.y));
  await asha.keyboard.press("Control+z");
  await until("undo moves it back", async () => val((await of("note"))[0].y) === val(note.y));
  await asha.keyboard.press("Control+Shift+z");
  await until("redo moves it again", async () => val((await of("note"))[0].y) !== val(note.y));
  await asha.keyboard.press("Control+z");
  await until("undo again", async () => (await line()) === before);

  // Resize with a corner, nudge, color, order.
  await asha.mouse.click(...p(580, 250));
  const width = val((await of("rect"))[0].w);
  const se = await asha.locator('[data-handle="se"]').boundingBox();
  await drag(asha, [se.x + 11, se.y + 11], [se.x + 41, se.y + 31]);
  await until("a corner resizes", async () => Math.abs(val((await of("rect"))[0].w) - width - 30) < 2);
  const x0 = val((await of("rect"))[0].x);
  for (let i = 0; i < 4; i++) await asha.keyboard.press("ArrowRight");
  await until("four nudges are saved together", async () => val((await of("rect"))[0].x) === x0 + 20);
  await asha.keyboard.press("Control+z");
  await until("and undone together", async () => val((await of("rect"))[0].x) === x0);
  await asha.getByRole("button", { name: /^Color/ }).click();
  await asha.getByRole("button", { name: "Blue" }).click();
  await until("color saves", async () => val((await of("rect"))[0].color) === "blue");
  await asha.getByRole("button", { name: /Send to back/ }).click();
  await until("send to back", async () => { const all = await items(); const z = val(all.find((i) => val(i.type) === "rect").z); return all.every((i) => val(i.type) === "rect" || val(i.z) > z); });

  // Marquee, duplicate, delete with undo, copy and paste.
  await drag(asha, p(460, 90), p(700, 470));
  await asha.getByText(/selected$/).first().waitFor();
  await asha.keyboard.press("Escape");
  await asha.mouse.click(...p(250, 230));
  await asha.keyboard.press("Control+d");
  await until("duplicate", async () => (await of("note")).length === 2);
  await asha.keyboard.press("Control+c"); await asha.keyboard.press("Control+v");
  await until("copy and paste", async () => (await of("note")).length === 3);
  await asha.keyboard.press("Delete"); await asha.keyboard.press("Control+z"); await asha.keyboard.press("Control+z"); await asha.keyboard.press("Control+z");
  await until("undo steps back through delete, paste and duplicate", async () => (await of("note")).length === 1);
  await asha.mouse.click(...p(250, 230));
  await asha.keyboard.press("Delete");
  await until("deleting an item takes its arrow along", async () => (await of("note")).length === 0 && (await of("arrow")).length === 1);
  await asha.keyboard.press("Control+z");
  await until("undo brings both back, still tied", async () => { const a = await of("arrow"); return a.length === 2 && a.some((i) => val(i.fromId) === note.id); });

  // Tasks.
  await asha.keyboard.press("Escape");
  await asha.keyboard.press("k");
  await asha.getByRole("textbox", { name: "Find a task" }).fill("photo");
  await asha.getByRole("menuitem", { name: /Book the photo studio/ }).click();
  await until("a task card is added", async () => (await of("task")).length === 1);
  await seed([[db("tasks/t1"), task({ spaceId, listId, createdBy: uid, title: "Studio is booked", statusId: "doing", assigneeIds: [uid], dueDate: day(3) })]]);
  const card = asha.locator(`[data-id="${(await of("task"))[0].id}"]`);
  await card.getByText("Studio is booked").waitFor();
  await card.getByText(/In progress/).waitFor();
  say("the card shows the live title and status");
  const cb = await card.boundingBox();
  await asha.mouse.click(cb.x + 40, cb.y + 20);
  await asha.getByRole("dialog", { name: "Task: Studio is booked" }).waitFor();
  await asha.keyboard.press("Escape");
  await drag(asha, [cb.x + 40, cb.y + 30], [cb.x + 340, cb.y + 230]);
  await asha.keyboard.press("Escape");
  await asha.mouse.click(...p(250, 230));
  await asha.getByRole("button", { name: "Make task" }).click();
  check(await asha.getByLabel("Task title").inputValue() === "Teaser video first,", "the first line becomes the title");
  await asha.getByRole("button", { name: "Create task" }).click();
  await until("a note turns into a task card", async () => (await of("task")).length === 2 && (await of("note")).length === 0);
  await asha.keyboard.press("Escape");
  await asha.getByRole("button", { name: "Show everything (1)" }).click();
  await pic(asha, "light");

  // List, export, themes, phone.
  await asha.getByRole("button", { name: "Item list" }).click();
  const side = asha.getByRole("complementary", { name: "Item list" });
  await side.getByRole("button", { name: /^Arrow from Task: Teaser video first, to Rectangle: Shop page/ }).waitFor();
  await side.getByRole("checkbox", { name: /Select Diamond/ }).check();
  await side.getByRole("checkbox", { name: /Select Ellipse/ }).check();
  await asha.getByRole("button", { name: "Connect" }).click();
  await until("two ticked items can be connected", async () => (await of("arrow")).length === 3);
  await side.getByRole("button", { name: "Options for Ellipse: Print" }).click();
  await asha.getByRole("menuitem", { name: "Edit text" }).click();
  await asha.getByRole("dialog").getByRole("textbox").fill("Print & post"); await asha.getByRole("button", { name: "Save", exact: true }).click();
  await side.getByRole("button", { name: "Ellipse: Print & post", exact: true }).waitFor();
  await pic(asha, "list");
  await side.getByRole("button", { name: "Close item list" }).click();
  for (const kind of ["PNG", "SVG"]) {
    await asha.getByRole("button", { name: "Export" }).click();
    const [file] = await Promise.all([asha.waitForEvent("download"), asha.getByRole("menuitem", { name: `Whole board as ${kind}` }).click()]);
    const to = `${shot ?? "."}/export.${kind.toLowerCase()}`;
    await file.saveAs(to);
    const data = readFileSync(to);
    check(kind === "PNG" ? data.subarray(1, 4).toString() === "PNG" && data.length > 5000 : data.toString().includes("Print &amp; post"), `export as ${kind} (${data.length} bytes)`);
  }
  await asha.keyboard.press("Escape");
  await asha.locator("[data-canvas]").focus(); await asha.keyboard.press("?");
  await asha.getByRole("dialog", { name: "Keyboard shortcuts" }).waitFor(); await pic(asha, "help"); await asha.keyboard.press("Escape");
  await theme(asha, "dark"); await pic(asha, "dark");
  await theme(asha, "light");
  await asha.setViewportSize({ width: 390, height: 844 });
  await asha.getByRole("button", { name: "Show everything (1)" }).click();
  await asha.waitForTimeout(300);
  await pic(asha, "phone");
}

/** Without a mouse, and with fingers. */
async function hands() {
  const w = await start();
  const { asha, db } = w;
  const bid = await newBoard(asha, w, "By hand");
  const items = async () => list(db(`boards/${bid}/items`));
  const box = asha.getByRole("textbox", { name: "Text" });
  const focused = () => asha.evaluate(() => document.activeElement?.hasAttribute("data-canvas"));
  await until("the canvas has the focus when a board opens", focused);
  await asha.keyboard.press("n"); await asha.keyboard.press("Enter");
  await box.fill("First"); await asha.keyboard.press("Control+Enter");
  check(await focused(), "finishing the text returns to the canvas");
  for (let i = 0; i < 6; i++) await asha.keyboard.press("Shift+ArrowLeft");
  await asha.getByRole("button", { name: "Rectangle (R)" }).focus(); await asha.keyboard.press("Enter");
  await box.fill("Second"); await asha.keyboard.press("Escape");
  await asha.keyboard.press("Control+a"); await asha.getByRole("button", { name: "Connect" }).focus(); await asha.keyboard.press("Enter");
  await until("two items and an arrow, made with the keyboard", async () => (await items()).map((i) => val(i.type)).sort().join() === "arrow,note,rect");
  await asha.keyboard.press("Enter");
  await asha.getByRole("textbox", { name: "Arrow label" }).fill("then"); await asha.keyboard.press("Escape");
  await until("the arrow gets a label", async () => (await items()).some((i) => val(i.type) === "arrow" && val(i.text) === "then"));
  await asha.waitForTimeout(500);
  const note = (await items()).find((i) => val(i.type) === "note");
  const at = await asha.locator(`[data-id="${note.id}"]`).boundingBox();
  await asha.mouse.dblclick(at.x + 40, at.y + 40);
  check(await box.inputValue() === "First", "double-click edits the text");
  await pic(asha, "typing");
  await box.fill("First, but longer so it has to wrap over a few lines and shrink to fit the note");
  await asha.keyboard.press("Escape"); await asha.keyboard.press("Escape");
  await pic(asha, "labels");

  await asha.setViewportSize({ width: 390, height: 844 });
  const cdp = await asha.context().newCDPSession(asha);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  const touch = (type, ...points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const view = () => asha.locator("[data-canvas] svg > g").first().getAttribute("transform");
  const zoom = async () => Number((await view()).match(/scale\(([\d.]+)/)[1]);
  await asha.getByRole("button", { name: "Show everything (1)" }).click();
  const [k0, v0] = [await zoom(), await view()];
  await touch("touchStart", [200, 650]); for (let i = 1; i <= 8; i++) await touch("touchMove", [200 + i * 5, 650 - i * 10]); await touch("touchEnd");
  check(await view() !== v0 && await zoom() === k0, "one finger on the background moves the board");
  await touch("touchStart", [180, 400], [220, 400]); for (let i = 1; i <= 8; i++) await touch("touchMove", [180 - i * 5, 400], [220 + i * 5, 400]); await touch("touchEnd");
  check(await zoom() > k0 * 2, "two fingers zoom");
  const before = (await items()).length;
  await asha.getByRole("button", { name: "Show everything (1)" }).click();
  await asha.getByRole("button", { name: "Sticky note (N)" }).click();
  await touch("touchStart", [200, 640]); await touch("touchEnd");
  await box.fill("Tapped"); await asha.locator("[data-canvas]").focus();
  await until("a tap places a note", async () => (await items()).length === before + 1);
  await asha.getByRole("button", { name: "Show everything (1)" }).click();
  await pic(asha, "phone");
  await asha.getByRole("button", { name: "Item list" }).click(); await pic(asha, "phone-list");
}

async function team() {
  const w = await start();
  const { asha, db } = w;
  const bid = await newBoard(asha, w, "Team board");
  const items = async () => list(db(`boards/${bid}/items`));
  const ben = await join(w, "Ben Okafor");
  await ben.goto(w.at(`whiteboards/${bid}`));
  const r = await asha.locator("[data-canvas]").boundingBox();
  const p = (x, y) => [r.x + x, r.y + y];
  const text = (page) => page.getByRole("textbox", { name: "Text" });
  await ben.getByText("An empty board.").waitFor();
  await asha.locator("[data-canvas]").focus();
  await asha.keyboard.press("n"); await asha.mouse.click(...p(300, 200)); await text(asha).fill("Shared"); await asha.keyboard.press("Escape");
  await ben.locator("[data-canvas]").getByText("Shared").waitFor();
  say("a new note reaches the other person live");
  // Asha types; Ben moves and recolors the same note and adds his own.
  await asha.mouse.dblclick(...p(300, 200));
  await text(asha).fill(""); await text(asha).pressSequentially("Typing while ", { delay: 10 });
  const note = ben.locator("[data-canvas] [data-id]").first();
  const nb = await note.boundingBox();
  const y0 = val((await items())[0].y);
  await drag(ben, [nb.x + 60, nb.y + 60], [nb.x + 160, nb.y + 200]);
  await ben.getByRole("button", { name: /^Color/ }).click(); await ben.getByRole("button", { name: "Green" }).click();
  await until("Ben’s move and color are saved", async () => val((await items())[0].color) === "green");
  await text(asha).pressSequentially("Ben moves it", { delay: 10 });
  check(await text(asha).inputValue() === "Typing while Ben moves it", "text being typed survives a remote change");
  await asha.waitForTimeout(1500);
  check(val((await items())[0].text) === "Typing while Ben moves it", "a pause in typing saves");
  const [saved] = await items();
  check(val(saved.color) === "green" && Math.abs(val(saved.y) - y0 - 140) < 2, "Ben’s color and place are kept");
  // Ben deletes it while Asha is still typing.
  await ben.keyboard.press("Delete");
  await until("Ben deleted the note", async () => (await items()).length === 0);
  await text(asha).pressSequentially("!");
  await asha.keyboard.press("Escape");
  await until("Asha’s text is put back", async () => val((await items())[0]?.text) === "Typing while Ben moves it!");
  await asha.keyboard.press("Escape");
  // Writes only at the end of a drag.
  let writes = 0;
  asha.on("request", (q) => { if (q.url().includes("/Write/channel") && q.method() === "POST" && (q.postData() ?? "").includes("writes")) writes++; });
  const box = await asha.locator("[data-canvas] [data-id]").first().boundingBox();
  await asha.mouse.move(box.x + 50, box.y + 50); await asha.mouse.down();
  for (let i = 0; i < 40; i++) await asha.mouse.move(box.x + 50 + i * 4, box.y + 50 + i * 2);
  const during = writes;
  await asha.mouse.up();
  await until("the drag is written after it ends", async () => writes > during);
  check(during === 0 && writes <= 2, `nothing is written during the drag, then ${writes}`);
  // Undo only touches your own work.
  await ben.keyboard.press("n"); await ben.mouse.click(...p(700, 400)); await text(ben).fill("From Ben"); await ben.keyboard.press("Escape");
  await asha.locator("[data-canvas]").getByText("From Ben").waitFor();
  for (let i = 0; i < 12; i++) await asha.keyboard.press("Control+z");
  await until("Asha’s undo leaves Ben’s note alone", async () => (await items()).map((i) => val(i.text)).join() === "From Ben");
  // Unknown and broken items never break the board.
  await seed([[db(`boards/${bid}/items/bad1`), { type: "hologram", createdBy: "x" }], [db(`boards/${bid}/items/bad2`), { type: "note", x: "a", w: null, text: 5, createdBy: "x" }], [db(`boards/${bid}/items/bad3`), { type: "arrow", points: "zzz", createdBy: "x" }], [db(`boards/${bid}/items/gone`), { type: "task", x: 0, y: 0, w: 240, h: 90, z: 1, color: "ink", text: "", points: [], fromId: null, toId: null, taskId: "nope", createdBy: "x" }]]);
  await asha.getByText("This task was deleted").waitFor();
  say("broken items are skipped and a deleted task is explained");
  // Board deleted under someone.
  await asha.getByRole("button", { name: "Whiteboard options" }).click(); await asha.getByRole("menuitem", { name: "Delete whiteboard" }).click(); await asha.getByRole("button", { name: "Delete whiteboard" }).click();
  await asha.waitForURL(/whiteboards$/);
  await ben.getByText("This whiteboard is gone").waitFor();
  check((await items()).length === 0, "deleting a board deletes its items");
}

async function many() {
  const w = await start();
  const { asha, db, uid } = w;
  const bid = "big";
  const types = ["note", "rect", "ellipse", "diamond", "text"];
  const colors = ["yellow", "orange", "red", "green", "blue", "purple", "ink"];
  const base = { points: [], fromId: null, toId: null, taskId: null, createdBy: uid };
  const rows = Array.from({ length: 260 }, (_, i) => [db(`boards/${bid}/items/i${i}`), { ...base, type: types[i % 5], x: (i % 20) * 220, y: Math.floor(i / 20) * 180, w: 180, h: types[i % 5] === "text" ? 26 : 140, z: i, color: colors[i % 7], text: `Idea number ${i} with a few more words to wrap`, points: types[i % 5] === "text" ? [20] : [] }]);
  const arrows = Array.from({ length: 40 }, (_, i) => [db(`boards/${bid}/items/a${i}`), { ...base, type: "arrow", x: 0, y: 0, w: 1, h: 1, z: 300 + i, color: "ink", text: "", points: [0, 0, 1, 1], fromId: `i${i * 6}`, toId: `i${i * 6 + 21}` }]);
  await seed([[db(`boards/${bid}`), { name: "Big board", createdBy: uid, createdAt: Date.now(), updatedAt: Date.now() }], ...rows, ...arrows]);
  await asha.goto(w.at(`whiteboards/${bid}`));
  await asha.locator('[data-id="i259"]').waitFor();
  check(await asha.locator("[data-canvas] [data-id]").count() === 300, "300 items are drawn");
  await asha.waitForTimeout(800);
  await pic(asha, "all");
  const frames = async (what, run) => {
    await asha.evaluate(() => { window.__f = []; let last = performance.now(); const t = () => { const n = performance.now(); window.__f.push(n - last); last = n; window.__r = requestAnimationFrame(t); }; window.__r = requestAnimationFrame(t); });
    await run();
    const f = await asha.evaluate(() => { cancelAnimationFrame(window.__r); return window.__f; });
    f.sort((a, b) => a - b);
    say(`${what}: ${f.length} frames, middle ${f[f.length >> 1].toFixed(1)} ms, slowest 5% ${f[Math.floor(f.length * 0.95)].toFixed(1)} ms, worst ${f.at(-1).toFixed(0)} ms`);
    return f[Math.floor(f.length * 0.95)];
  };
  const r = await asha.locator("[data-canvas]").boundingBox();
  const mid = [r.x + r.width / 2, r.y + r.height / 2];
  await asha.mouse.move(...mid);
  const slow = [];
  slow.push(await frames("panning with the wheel", async () => { for (let i = 0; i < 60; i++) await asha.mouse.wheel(6, i < 30 ? 8 : -8); }));
  slow.push(await frames("zooming", async () => { await asha.keyboard.down("Control"); for (let i = 0; i < 40; i++) await asha.mouse.wheel(0, i < 20 ? -12 : 12); await asha.keyboard.up("Control"); }));
  const one = await asha.locator('[data-id="i126"]').boundingBox();
  slow.push(await frames("dragging one item with arrows", async () => { await asha.mouse.move(one.x + 5, one.y + 5); await asha.mouse.down(); for (let i = 0; i < 60; i++) await asha.mouse.move(one.x + 5 + i * 2, one.y + 5 + i); await asha.mouse.up(); }));
  await asha.keyboard.press("Control+a");
  await asha.getByText("300 selected").waitFor();
  // Reported, not checked: React's development build makes this several times slower than the real one.
  const all = await frames("dragging all 300", async () => { await asha.mouse.move(one.x + 125, one.y + 65); await asha.mouse.down(); for (let i = 0; i < 40; i++) await asha.mouse.move(one.x + 125 + i, one.y + 65 + i); await asha.mouse.up(); });
  check(all < 400, "dragging everything keeps moving");
  await until("moving 260 items is saved", async () => { const all = await list(db(`boards/${bid}/items`)); return val(all.find((i) => i.id === "i0").x) !== 0 && val(all.find((i) => i.id === "i99").x) !== (99 % 20) * 220; });
  check(Math.max(...slow) < 120, "panning, zooming and dragging an item stay smooth, in a development build");
  await asha.keyboard.press("Control+d");
  await until("duplicating 300 items passes the rules", async () => (await asha.locator("[data-canvas] [data-id]").count()) === 600);
  await asha.waitForTimeout(1500);
  await asha.goto(w.at("whiteboards"));
  await asha.getByRole("button", { name: "Options for Big board" }).click(); await asha.getByRole("menuitem", { name: "Duplicate" }).click();
  await asha.getByRole("link", { name: /Big board copy/ }).waitFor();
  await asha.getByText("Big board copied").waitFor();
  await pic(asha, "boards");
  await asha.getByRole("button", { name: "Options for Big board", exact: true }).click(); await asha.getByRole("menuitem", { name: "Delete" }).click(); await asha.getByRole("button", { name: "Delete whiteboard" }).click();
  await asha.getByRole("link", { name: /^Big board Changed/ }).waitFor({ state: "detached" });
  check((await list(db(`boards/${bid}/items`))).length === 0, "deleting 600 items in several batches leaves none behind");
}

try { await { dash, board, hands, team, many }[only](); console.log("OK", only); } catch (e) {
  console.log("FAIL", e.message.slice(0, 1500)); process.exitCode = 1;
  for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `${shot ?? "."}/${only}-fail-${i}.png`, timeout: 5000 }).catch(() => {});
}
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
