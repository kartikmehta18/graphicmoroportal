// Today, list and space pages: every view, drag and drop, bulk edits, filters and the status editor.
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const shot = process.argv[2];
const { browser, person, problems } = await launch();
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// Direct emulator access, only ever inside the workspace this script creates.
const DB = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const H = { Authorization: "Bearer owner", "Content-Type": "application/json" };
const enc = (v) => v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === "object" ? { mapValue: { fields: fields(v) } } : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const dec = (v) => v.arrayValue ? (v.arrayValue.values ?? []).map(dec) : v.mapValue ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, dec(x)])) : "integerValue" in v ? Number(v.integerValue) : "nullValue" in v ? null : Object.values(v)[0];
const http = async (url, opts) => { const r = await fetch(url, { headers: H, ...opts }); const j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 300)); return j; };

let step = "start";
const at = (s) => { step = s; console.log(`- ${s}`); };
const until = async (what, fn) => { for (let i = 0; i < 40; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); } throw new Error(`Timed out: ${what}`); };
try {
  const id = stamp();
  const p = await person("Asha Rao", `asha.${id}@example.com`);
  const snap = async (name, page = p) => { if (shot) await page.screenshot({ path: `${shot}/${name}.png` }); };
  const wid = await newWorkspace(p, "Harbour Studio");
  const W = `${DB}/workspaces/${wid}`;
  const list = async (c) => ((await http(`${W}/${c}?pageSize=300`)).documents ?? []).map((d) => ({ id: d.name.split("/").pop(), ...dec({ mapValue: { fields: d.fields } }) }));
  const put = (c, docId, data) => http(`${W}/${c}/${docId}`, { method: "PATCH", body: JSON.stringify({ fields: fields(data) }) });
  const task = async (title) => (await list("tasks")).find((t) => t.title === title);
  await until("first space and list", async () => (await list("lists")).length > 0);
  const [space] = await list("spaces");
  const [first] = await list("lists");
  const uid = (await list("members"))[0].id;
  await put("members", "ben", { name: "Ben Okafor", email: `ben.${id}@example.com`, photoURL: null, title: "Editor", joinedAt: Date.now() });
  await put("folders", "fold", { spaceId: space.id, name: "Campaigns", order: 1, createdBy: uid });
  await put("lists", "second", { spaceId: space.id, folderId: "fold", name: "Spring launch", description: "", order: Date.now(), createdBy: uid });
  const base = { listId: first.id, spaceId: space.id, parentId: null, description: "", statusId: "todo", priority: null, assigneeIds: [], tags: [], startDate: null, dueDate: null, estimateMinutes: null, checklist: [], links: [], blockedBy: [], commentCount: 0, createdBy: uid, createdAt: Date.now(), updatedAt: Date.now(), completedAt: null };
  const seed = [
    ["a", { title: "Draft the brief", dueDate: day(-2), startDate: day(-6), priority: "urgent", assigneeIds: [uid], tags: ["writing", "launch"], checklist: [{ id: "1", text: "x", done: true }, { id: "2", text: "y", done: false }] }],
    ["b", { title: "Book the photographer", dueDate: day(0), priority: "high", assigneeIds: [uid, "ben"], commentCount: 3 }],
    ["c", { title: "Collect product shots", startDate: day(1), dueDate: day(5), assigneeIds: ["ben"], blockedBy: ["b"], tags: ["launch"] }],
    ["d", { title: "Edit the launch video", statusId: "doing", startDate: day(3), dueDate: day(9), blockedBy: ["c"], assigneeIds: [uid] }],
    ["e", { title: "Collect customer quotes", assigneeIds: [uid] }],
    ["f", { title: "Pick the venue", statusId: "done", dueDate: day(-4), completedAt: Date.now() }],
    ["g", { title: "Send the invoice", dueDate: day(-1), assigneeIds: ["ben"], listId: "second" }],
    ["h", { title: "Find a studio", parentId: "b", dueDate: day(12), assigneeIds: [uid] }],
  ];
  for (const [i, [tid, data]] of seed.entries()) await put("tasks", tid, { ...base, ...data, order: 1000 * (i + 1) });
  await put("posts", "post1", { title: "Behind the scenes reel", body: "", platforms: ["instagram"], status: "scheduled", scheduledAt: new Date().setHours(23, 30, 0, 0), publishedAt: null, remindedAt: null, channelId: null, ownerId: uid, mediaUrl: "", createdBy: uid, createdAt: Date.now(), updatedAt: Date.now() });

  at("today");
  await p.getByRole("region", { name: "Overdue" }).getByRole("button", { name: "Draft the brief", exact: true }).waitFor();
  await p.getByText("Part of Book the photographer").waitFor();
  await p.getByRole("region", { name: "Waiting on others" }).getByText("Send the invoice").waitFor();
  await p.getByRole("region", { name: "Posts due today" }).getByText("Behind the scenes reel").waitFor();
  await p.getByRole("link", { name: "Write update" }).waitFor();
  await p.getByLabel("Add a task for today").fill("Call the printer");
  await p.keyboard.press("Enter");
  await p.getByRole("region", { name: "Today", exact: true }).getByText("Call the printer").waitFor();
  await snap("today");
  await p.getByRole("checkbox", { name: "Complete Call the printer" }).click();
  await until("completed", async () => { const t = await task("Call the printer"); return t.statusId === "done" && t.completedAt; });
  await p.getByRole("button", { name: "Undo" }).click();
  await until("undone", async () => { const t = await task("Call the printer"); return t.statusId === "todo" && t.completedAt === null; });
  await p.setViewportSize({ width: 390, height: 800 }); await snap("today-390"); await p.setViewportSize({ width: 1360, height: 850 });

  at("list");
  await p.goto(`${BASE}/w/${wid}/l/${first.id}`);
  const todo = p.getByRole("region", { name: "To do" });
  await todo.getByRole("button", { name: "Draft the brief", exact: true }).waitFor();
  await todo.getByRole("button", { name: "Add task" }).click();
  await p.getByRole("textbox", { name: "Add task" }).fill("Order name badges");
  await p.keyboard.press("Enter");
  await todo.getByRole("button", { name: "Order name badges", exact: true }).waitFor();
  await p.keyboard.press("Escape");
  await p.getByRole("button", { name: "Show subtasks of Book the photographer" }).click();
  await p.getByRole("button", { name: "Find a studio", exact: true }).waitFor();
  const row = (title) => todo.getByRole("listitem").filter({ has: p.getByRole("button", { name: title, exact: true }) }).first();
  await row("Order name badges").getByRole("button", { name: /^Priority/ }).click();
  await p.getByRole("menuitem", { name: "Low" }).click();
  await until("priority", async () => (await task("Order name badges")).priority === "low");
  await snap("list");

  at("list: keyboard reorder, mouse move between statuses");
  const grip = (title) => p.getByRole("button", { name: `Move ${title}`, exact: true });
  const press = async (...keys) => { for (const k of keys) { await p.keyboard.press(k); await p.waitForTimeout(200); } };
  await grip("Collect product shots").focus();
  await press("Space", "ArrowUp", "ArrowUp", "Space");
  await until("moved to top", async () => (await task("Collect product shots")).order < (await task("Draft the brief")).order);
  const drag = async (from, to, dy = 0) => {
    let a, b; // a card that is being redrawn has no place for a moment
    for (let i = 0; i < 30 && !(a && b); i++) { a = await from.boundingBox(); b = await to.boundingBox(); if (!a || !b) await p.waitForTimeout(100); }
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down();
    await p.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 3 });
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + dy, { steps: 12 }); await p.waitForTimeout(250);
    if (shot) await snap(`drag-${step.split(":")[0]}`);
    await p.mouse.up();
  };
  await grip("Collect customer quotes").hover();
  await drag(grip("Collect customer quotes"), p.getByRole("button", { name: "Edit the launch video", exact: true }));
  await until("list status move", async () => (await task("Collect customer quotes")).statusId === "doing");
  await p.getByRole("region", { name: "In progress" }).getByRole("button", { name: "Collect customer quotes", exact: true }).waitFor();

  at("list: bulk edit");
  await p.getByLabel("Select Draft the brief").check();
  await p.getByLabel("Select Order name badges").check();
  const bar = p.getByRole("toolbar", { name: "Edit selected tasks" });
  await bar.getByText("2 selected").waitFor(); await snap("bulk");
  await bar.getByRole("button", { name: "Status" }).click();
  await p.getByRole("menuitem", { name: "In review" }).click();
  await until("bulk status", async () => (await task("Draft the brief")).statusId === "review" && (await task("Order name badges")).statusId === "review");
  await p.getByLabel("Select Draft the brief").uncheck();
  await bar.getByRole("button", { name: "Move" }).click();
  await p.getByRole("menuitem", { name: "Spring launch" }).click();
  await until("bulk move", async () => (await task("Order name badges")).listId === "second");
  await p.getByLabel("Select Call the printer").check();
  await bar.getByRole("button", { name: "Delete" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Delete 1 task" }).click();
  await until("bulk delete", async () => !(await task("Call the printer")));

  at("filters");
  await p.getByLabel("Filter by title or tag").fill("zzz");
  await p.getByText("No tasks match these filters").waitFor();
  await p.getByRole("button", { name: "Clear filters" }).first().click();
  await p.getByRole("button", { name: "Priority", exact: true }).click();
  await p.getByRole("menuitem", { name: "High" }).click(); await p.keyboard.press("Escape");
  await p.getByRole("button", { name: "Book the photographer", exact: true }).waitFor();
  await until("filtered", async () => !(await p.getByRole("button", { name: "Collect product shots", exact: true }).count()));
  await p.getByRole("button", { name: "Clear filters" }).click();
  for (const g of ["Assignee", "Priority", "Due date"]) {
    await p.getByRole("button", { name: /^Group:/ }).click();
    await p.getByRole("menuitem", { name: g }).click(); await p.waitForTimeout(150); await snap(`group-${g.split(" ")[0].toLowerCase()}`);
  }

  at("board");
  await p.getByRole("button", { name: "Board", exact: true }).click();
  await p.waitForURL(/view=board/);
  const card = (title) => p.getByRole("button", { name: title, exact: true });
  await card("Book the photographer").waitFor(); await snap("board");
  await drag(card("Book the photographer"), card("Edit the launch video"));
  await until("board mouse move", async () => (await task("Book the photographer")).statusId === "doing");
  await p.waitForTimeout(300);
  await grip("Collect product shots").focus();
  await press("Space", "ArrowRight", "ArrowRight", "ArrowRight", "Space");
  await until("board keyboard move", async () => { const t = await task("Collect product shots"); return t.statusId === "done" && t.completedAt; });
  await p.getByRole("region", { name: "In review" }).getByRole("button", { name: "Add task" }).click();
  await p.getByRole("textbox", { name: "Add task" }).fill("Proofread captions"); await p.keyboard.press("Enter");
  await until("board add", async () => (await task("Proofread captions"))?.statusId === "review");

  at("calendar");
  await p.getByRole("button", { name: "Calendar", exact: true }).click();
  const cell = (n) => p.locator(`[data-day="${n}"]`);
  await cell(day(0)).getByRole("button", { name: /Book the photographer/ }).waitFor(); await snap("calendar");
  const other = new Date().getDate() > 15 ? day(-8) : day(8);
  await drag(cell(day(0)).getByRole("button", { name: /Book the photographer/ }), cell(other), 20);
  await until("calendar move", async () => (await task("Book the photographer")).dueDate === other);
  await drag(p.getByRole("region", { name: "No date" }).getByRole("button", { name: /Collect customer quotes/ }), cell(day(0)), 20);
  await until("tray to day", async () => (await task("Collect customer quotes")).dueDate === day(0));
  await cell(other).getByRole("button", { name: /^Add task on/ }).click({ position: { x: 60, y: 105 } });
  await p.getByRole("dialog").getByLabel("Task title").waitFor(); await p.keyboard.press("Escape");

  at("timeline");
  await p.getByRole("button", { name: "Timeline", exact: true }).click();
  const barOf = (t) => p.getByRole("button", { name: new RegExp(`^${t}, .*move it by a day`) });
  await barOf("Edit the launch video").waitFor(); await p.waitForTimeout(200); await snap("timeline");
  const box = await barOf("Edit the launch video").boundingBox();
  await p.mouse.move(box.x + 60, box.y + 10); await p.mouse.down(); await p.mouse.move(box.x + 142, box.y + 10, { steps: 6 }); await p.mouse.up();
  await until("bar moved", async () => { const t = await task("Edit the launch video"); return t.startDate === day(5) && t.dueDate === day(11); });
  await p.getByRole("button", { name: /^End of Edit the launch video/ }).focus(); await p.keyboard.press("ArrowLeft");
  await until("bar resized", async () => { const t = await task("Edit the launch video"); return t.startDate === day(5) && t.dueDate === day(10); });
  if (new URL(p.url()).searchParams.has("task")) throw new Error("Dragging a bar opened the task");
  await until("dependency line", async () => (await p.locator("path[data-link]").count()) > 0);
  await p.getByRole("button", { name: "Months" }).click(); await p.waitForTimeout(200); await snap("timeline-months");

  at("space");
  await p.goto(`${BASE}/w/${wid}/s/${space.id}`);
  await p.getByRole("heading", { name: "Lists and folders" }).waitFor(); await p.waitForTimeout(300); await snap("space");
  await p.getByRole("button", { name: "Edit statuses" }).last().click();
  const dlg = p.getByRole("dialog", { name: /Statuses in/ });
  if (!(await dlg.getByRole("button", { name: /Keep at least one .Completed/ }).isDisabled())) throw new Error("The last completed status can be deleted");
  await dlg.getByRole("textbox", { name: "Status name" }).first().fill("Up next");
  await snap("statuses");
  const inReview = (await list("tasks")).filter((t) => t.statusId === "review").length;
  await dlg.getByRole("button", { name: "Delete In review" }).click();
  await dlg.getByLabel("Move tasks to").selectOption({ label: "In progress" }); await snap("status-delete");
  await dlg.getByRole("button", { name: "Delete status" }).click();
  await dlg.getByRole("button", { name: "Save statuses" }).click();
  await dlg.waitFor({ state: "detached" });
  const after = await list("tasks");
  if (!inReview || after.some((t) => t.statusId === "review")) throw new Error("Tasks were left in the deleted status");
  if ((await list("spaces"))[0].statuses.map((s) => s.name).join() !== "Up next,In progress,Done") throw new Error("Statuses were not saved");
  await p.getByRole("button", { name: "Board", exact: true }).click();
  await p.getByRole("region", { name: "Up next" }).waitFor(); await snap("space-board");

  at("phone width and dark");
  await p.setViewportSize({ width: 390, height: 800 });
  for (const v of ["list", "board", "calendar", "timeline"]) {
    await p.goto(`${BASE}/w/${wid}/l/${first.id}?view=${v}`);
    await p.getByRole("button", { name: "New task" }).last().waitFor(); await p.waitForTimeout(500); await snap(`${v}-390`);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) throw new Error(`${v} is ${over}px wider than the phone screen`);
  }
  await p.setViewportSize({ width: 1360, height: 850 });
  await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await p.waitForTimeout(200); await snap("timeline-dark");
  await p.getByRole("button", { name: "List", exact: true }).click(); await p.waitForTimeout(200); await snap("list-dark");

  at("missing");
  await p.goto(`${BASE}/w/${wid}/l/nope`); await p.getByText("This list is not here").waitFor();
  await p.goto(`${BASE}/w/${wid}/s/nope`); await p.getByText("This space is not here").waitFor();
  console.log("OK", wid);
} catch (e) {
  console.log(`FAIL at "${step}"`, e.message.slice(0, 1500)); process.exitCode = 1;
  if (shot) for (const c of browser.contexts()) await c.pages()[0]?.screenshot({ path: `${shot}/fail.png` });
}
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
