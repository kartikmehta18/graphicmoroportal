// Custom fields. Parts: "edit" (manage and fill in), "views" (columns, sort, filter, group, cards, export), "rules" (move, copy, permissions, leftovers).
import { readFileSync } from "node:fs";
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const part = process.argv[2] ?? "edit";
const shot = process.argv[3];
const { browser, person, problems } = await launch();

// Direct emulator access, only ever inside the workspace this script creates.
const DB = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const enc = (v) => v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === "object" ? { mapValue: { fields: pack(v) } } : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
const pack = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const dec = (v) => v.arrayValue ? (v.arrayValue.values ?? []).map(dec) : v.mapValue ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, dec(x)])) : "integerValue" in v ? Number(v.integerValue) : "nullValue" in v ? null : Object.values(v)[0];
const http = async (url, opts) => { const r = await fetch(url, { headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, ...opts }); const j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 300)); return j; };
let step = "start";
const at = (s) => { step = s; console.log(`- ${s}`); };
const until = async (what, fn) => { for (let i = 0; i < 40; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); } throw new Error(`Timed out: ${what}`); };
const check = (ok, what) => { if (!ok) throw new Error(`Expected ${what}`); };

try {
  const id = stamp();
  const p = await person("Asha Rao", `asha.${id}@example.com`);
  const snap = async (name, page = p) => { if (shot) await page.screenshot({ path: `${shot}/${name}.png` }); };
  const theme = (page, t) => page.evaluate((v) => { document.documentElement.dataset.theme = v; }, t);
  const wid = await newWorkspace(p, "Harbour Studio");
  const W = `${DB}/workspaces/${wid}`;
  const list = async (c) => ((await http(`${W}/${c}?pageSize=300`)).documents ?? []).map((d) => ({ id: d.name.split("/").pop(), ...dec({ mapValue: { fields: d.fields } }) }));
  const put = (c, docId, data) => http(`${W}/${c}/${docId}`, { method: "PATCH", body: JSON.stringify({ fields: pack(data) }) });
  const task = async (title) => (await list("tasks")).find((t) => t.title === title);
  const field = async (name) => (await list("fields")).find((f) => f.name === name);
  await until("first list", async () => (await list("lists")).length > 0);
  const [space] = await list("spaces");
  const [first] = await list("lists");
  const uid = (await list("members"))[0].id;
  const base = { listId: first.id, spaceId: space.id, parentId: null, description: "", statusId: "todo", priority: null, assigneeIds: [], tags: [], startDate: null, dueDate: null, estimateMinutes: null, checklist: [], links: [], blockedBy: [], commentCount: 0, createdBy: uid, createdAt: Date.now(), updatedAt: Date.now(), completedAt: null };
  const opts = (...labels) => labels.map((label, i) => ({ id: label.toLowerCase(), label, color: ["#0B6E5A", "#2F6DB5", "#B4540A"][i] }));
  const seedField = (fid, name, type, order, more = {}) => put("fields", fid, { name, type, options: [], currency: "", spaceId: null, order, createdBy: uid, createdAt: Date.now(), ...more });
  const seedAll = async () => {
    await seedField("client", "Client", "select", 1, { options: opts("Acme", "Borealis", "Cobalt") });
    await seedField("budget", "Budget", "money", 2, { currency: "INR" });
    await seedField("channels", "Channels", "multi", 3, { options: opts("Reel", "Story", "Blog") });
    await seedField("approved", "Approved", "checkbox", 4, { spaceId: space.id });
    await seedField("brief", "Brief", "url", 5);
    await seedField("lead", "Lead", "person", 6);
    await seedField("note", "Note", "text", 7);
    for (const [i, [tid, title, custom, more]] of [
      ["a", "Draft the brief", { client: "borealis", budget: 1200, channels: ["story", "reel"], approved: true, brief: "https://example.com/brief", lead: [uid], note: "=SUM(A1:A9)" }],
      ["b", "Book the photographer", { client: "acme", budget: 90000, lead: ["gone-person"] }],
      ["c", "Collect product shots", { client: "removed-option", budget: "not a number", channels: "wrong", deletedField: 5, brief: "javascript:alert(1)" }],
      ["d", "Edit the launch video", { budget: -50.5, note: "Colour pass first" }, { statusId: "doing" }],
      ["e", "Find a studio", { budget: 300, approved: true }, { parentId: "a" }],
    ].entries()) await put("tasks", tid, { ...base, title, custom, order: 1000 * (i + 1), ...more });
  };

  if (part === "edit") {
    at("empty state on the space page");
    await p.goto(`${BASE}/w/${wid}/s/${space.id}`);
    await p.getByRole("button", { name: "Add field" }).click();
    const d = p.getByRole("dialog", { name: /Custom fields in/ });
    await d.getByText("No custom fields yet").waitFor();
    await snap("manager-empty");
    const make = async (name, type, more) => {
      await d.getByRole("button", { name: "Add field" }).click();
      await d.getByLabel("Name", { exact: true }).fill(name);
      await d.getByLabel("Type", { exact: true }).selectOption(type);
      await more?.();
      await d.getByRole("button", { name: "Add field" }).click();
      await d.getByRole("button", { name: `Edit ${name}`, exact: true }).waitFor();
    };
    await d.getByRole("button", { name: "Add field" }).click();
    await d.getByRole("button", { name: "Add field" }).click();
    await d.getByText("Give the field a name.").waitFor();
    await d.getByRole("button", { name: "Back" }).click();
    await make("Client", "select", async () => {
      await d.getByLabel("Choice name").nth(0).fill("Acme");
      await d.getByLabel("Choice name").nth(1).fill("Borealis");
      await d.getByLabel("Choice name").nth(1).press("Enter");
      await p.keyboard.type("Cobalt");
      await d.getByRole("button", { name: "Color of Cobalt" }).click();
      await p.getByRole("radio", { name: "Color 6" }).click();
      await p.keyboard.press("Escape");
      await snap("manager-form");
    });
    await make("Budget", "money", () => d.getByLabel("Currency").selectOption("INR"));
    await make("Hours", "number");
    await make("Channels", "multi", async () => { await d.getByLabel("Choice name").nth(0).fill("Reel"); await d.getByLabel("Choice name").nth(1).fill("Story"); });
    await make("Shoot day", "date");
    await make("Approved", "checkbox", () => d.getByLabel("Where it shows").selectOption(""));
    await make("Brief", "url");
    await make("Lead", "person");
    await make("Note", "text");
    check((await field("Approved")).spaceId === null && (await field("Note")).spaceId === space.id, "the chosen space to be saved");
    check((await field("Client")).options.map((o) => o.label).join() === "Acme,Borealis,Cobalt", "three choices");
    at("reorder with the keyboard");
    await d.getByRole("button", { name: "Move Note" }).focus();
    await p.keyboard.press("Space"); await p.waitForTimeout(200);
    await p.keyboard.press("ArrowUp"); await p.waitForTimeout(200);
    await p.keyboard.press("Space");
    await until("order saved", async () => (await field("Note")).order < (await field("Lead")).order);
    await snap("manager");
    await d.getByRole("button", { name: "Close" }).click();
    await snap("space-overview");

    at("fill in from the panel");
    await put("tasks", "t", { ...base, title: "Shoot the launch film", order: 1000 });
    await p.goto(`${BASE}/w/${wid}/l/${first.id}?task=t`);
    const s = p.getByRole("region", { name: "Custom fields" });
    await s.getByRole("button", { name: "Client: none" }).click();
    await p.getByRole("menuitem", { name: "Borealis" }).click();
    await s.getByLabel("Budget").fill("lots"); await p.keyboard.press("Enter");
    await s.getByText("Use digits only").waitFor();
    await s.getByLabel("Budget").fill("₹1,25,000.50"); await p.keyboard.press("Enter");
    await s.getByLabel("Hours").fill("12.5"); await s.getByLabel("Hours").blur();
    await s.getByRole("button", { name: "Channels: none" }).click();
    await p.getByRole("menuitem", { name: "Story" }).click();
    await p.getByRole("menuitem", { name: "Reel" }).click();
    await p.keyboard.press("Escape");
    await s.getByRole("button", { name: "Shoot day: none" }).click();
    await p.getByRole("button", { name: "Tomorrow" }).click();
    await s.getByRole("checkbox", { name: "Approved" }).click();
    await s.getByLabel("Brief").fill("not a link"); await p.keyboard.press("Enter");
    await s.getByText("Enter a full web address").waitFor();
    await s.getByLabel("Brief").fill("example.com/brief"); await p.keyboard.press("Enter");
    await s.getByRole("link", { name: "Brief: https://example.com/brief" }).waitFor();
    await s.getByRole("button", { name: "Lead: nobody" }).click();
    await p.getByRole("menuitem", { name: "Asha Rao" }).click();
    await p.keyboard.press("Escape");
    await s.getByLabel("Note").fill("Needs a permit"); await s.getByLabel("Note").blur();
    const ids = Object.fromEntries((await list("fields")).map((f) => [f.name, f]));
    await until("every value saved", async () => {
      const c = (await task("Shoot the launch film")).custom ?? {};
      return c[ids.Client.id] === ids.Client.options[1].id && c[ids.Budget.id] === 125000.5 && c[ids.Hours.id] === 12.5 && c[ids.Channels.id]?.length === 2
        && /^\d{4}-/.test(c[ids["Shoot day"].id]) && c[ids.Approved.id] === true && c[ids.Brief.id] === "https://example.com/brief" && c[ids.Lead.id]?.[0] === uid && c[ids.Note.id] === "Needs a permit";
    });
    await p.getByText(/set Budget to/).first().waitFor();
    await snap("panel");
    await theme(p, "dark"); await snap("panel-dark"); await theme(p, "light");
    await p.setViewportSize({ width: 390, height: 800 });
    await s.getByRole("button", { name: "Edit fields" }).scrollIntoViewIfNeeded(); await snap("panel-390");
    await p.setViewportSize({ width: 1360, height: 850 });
    at("clear values");
    await s.getByRole("button", { name: /^Client: Borealis/ }).click();
    await p.getByRole("menuitem", { name: "Clear" }).click();
    await s.getByLabel("Budget").fill(""); await s.getByLabel("Budget").blur();
    await s.getByRole("checkbox", { name: "Approved" }).click();
    await until("cleared", async () => { const c = (await task("Shoot the launch film")).custom; return !(ids.Client.id in c) && !(ids.Budget.id in c) && !(ids.Approved.id in c) && c[ids.Hours.id] === 12.5; });

    at("edit and delete from settings");
    await p.goto(`${BASE}/w/${wid}/settings?tab=fields`);
    await p.getByRole("button", { name: "Edit Channels" }).click();
    await p.getByLabel("Name", { exact: true }).fill("Formats");
    await p.getByRole("button", { name: "Delete Story" }).click();
    await p.getByText("Saving clears “Story” from 1 task.").waitFor();
    check(await p.getByLabel("Type", { exact: true }).isDisabled(), "the type to be locked");
    await p.getByRole("button", { name: "Save field" }).click();
    await p.getByRole("button", { name: "Edit Formats" }).waitFor();
    await p.getByRole("button", { name: "Delete Hours" }).click();
    await p.getByText("1 task has something filled in here").waitFor();
    await snap("delete");
    await p.getByRole("button", { name: "Delete field" }).click();
    await until("deleted", async () => !(await field("Hours")));
    await snap("settings");
    await p.setViewportSize({ width: 390, height: 800 }); await theme(p, "dark"); await snap("settings-390-dark");
  }

  if (part === "views") {
    await seedAll();
    at("columns");
    await p.goto(`${BASE}/w/${wid}/l/${first.id}`);
    const row = (t) => p.getByRole("listitem").filter({ has: p.getByRole("button", { name: t, exact: true }) }).last();
    await p.getByRole("button", { name: "Columns" }).click();
    for (const n of ["Client", "Budget", "Channels", "Approved", "Brief", "Lead", "Note"]) await p.getByRole("menuitem", { name: n, exact: true }).click();
    await snap("columns-menu");
    await p.keyboard.press("Escape");
    await p.reload();
    await p.getByRole("button", { name: "Columns: 7" }).waitFor();
    await row("Draft the brief").getByRole("button", { name: "Client: Borealis" }).waitFor();
    await row("Collect product shots").getByRole("button", { name: "Client: none" }).waitFor();
    await row("Collect product shots").getByRole("button", { name: "Channels: none" }).waitFor();
    check(await p.locator('a[href^="javascript"]').count() === 0, "no script links");
    await snap("list"); await p.locator(".overflow-auto").first().evaluate((el) => { el.scrollLeft = 400; }); await snap("list-scrolled"); await p.locator(".overflow-auto").first().evaluate((el) => { el.scrollLeft = 0; });
    await row("Collect product shots").getByLabel("Budget").fill("450"); await p.keyboard.press("Enter");
    await row("Collect product shots").getByRole("button", { name: "Client: none" }).click();
    await p.getByRole("menuitem", { name: "Cobalt" }).click();
    await until("inline edits", async () => { const c = (await task("Collect product shots")).custom; return c.budget === 450 && c.client === "cobalt" && c.deletedField === 5; });
    await p.getByRole("button", { name: "Show subtasks of Draft the brief" }).click();
    await row("Find a studio").getByLabel("Budget").waitFor();

    at("sort");
    const order = async () => (await p.getByRole("region", { name: "To do" }).getByRole("checkbox", { name: /^Select/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label").slice(7)))).join("|");
    await p.getByRole("button", { name: /^Sort/ }).click();
    await p.getByRole("menuitem", { name: "Budget, high to low" }).click();
    await until("sorted by budget", async () => (await order()) === "Book the photographer|Draft the brief|Collect product shots");
    await p.getByRole("button", { name: /^Sort/ }).click();
    await p.getByRole("menuitem", { name: "Client", exact: true }).click();
    await until("sorted by client", async () => (await order()) === "Book the photographer|Draft the brief|Collect product shots");

    at("group and add into a group");
    await p.getByRole("button", { name: /^Group/ }).click();
    await p.getByRole("menuitem", { name: "Client", exact: true }).click();
    await p.getByRole("region", { name: "Borealis" }).getByRole("button", { name: "Draft the brief", exact: true }).waitFor();
    await p.getByRole("region", { name: "No Client" }).getByRole("button", { name: "Edit the launch video", exact: true }).waitFor();
    await p.getByRole("region", { name: "Acme" }).getByRole("button", { name: "Add task" }).click();
    await p.keyboard.type("Write captions"); await p.keyboard.press("Enter");
    await until("group value on the new task", async () => (await task("Write captions"))?.custom?.client === "acme");
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Move Draft the brief" }).focus();
    await p.keyboard.press("Space"); await p.waitForTimeout(250);
    for (let i = 0; i < 2; i++) { await p.keyboard.press("ArrowDown"); await p.waitForTimeout(250); }
    await snap("group-drag");
    await p.keyboard.press("Space");
    await until("dropped into Cobalt", async () => (await task("Draft the brief")).custom.client === "cobalt");
    await snap("grouped");

    at("filter");
    await p.getByRole("button", { name: "Fields", exact: true }).click();
    await p.getByRole("group", { name: "Approved" }).getByRole("menuitem", { name: "Ticked", exact: true }).click();
    await snap("filter-menu");
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Book the photographer", exact: true }).waitFor({ state: "detached" });
    check(await p.getByRole("button", { name: "Draft the brief", exact: true }).count() === 1, "the approved task to stay");
    await p.getByRole("button", { name: "Clear filters" }).click();
    await p.getByRole("button", { name: "Book the photographer", exact: true }).waitFor();

    at("export");
    const [file] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Export" }).click()]);
    const csv = readFileSync(await file.path(), "utf8");
    const lines = csv.replace("\uFEFF", "").trim().split("\r\n");
    console.log(file.suggestedFilename(), "\n" + lines.join("\n"));
    check(lines[0].endsWith("Client,Budget (INR),Channels,Approved,Brief,Lead,Note"), "field headings");
    check(lines.length === 7, "six tasks");
    const brief = lines.find((l) => l.startsWith("Draft the brief,"));
    check(brief.endsWith(`Cobalt,1200,"Reel, Story",Yes,https://example.com/brief,Asha Rao,'=SUM(A1:A9)`), "a guarded formula and readable values");
    check(lines.some((l) => l.startsWith("Find a studio,Draft the brief,")), "the subtask with its parent");
    check(lines.find((l) => l.startsWith("Edit the launch video,")).includes(",-50.5,"), "a negative amount as a number");

    at("dark, phone and board");
    await theme(p, "dark"); await snap("list-dark");
    await p.setViewportSize({ width: 390, height: 800 }); await snap("list-390-dark");
    await theme(p, "light"); await snap("list-390");
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways page scroll");
    await p.setViewportSize({ width: 1360, height: 850 });
    await p.goto(`${BASE}/w/${wid}/l/${first.id}?view=board`);
    await p.getByRole("button", { name: "Card fields" }).click();
    await p.getByRole("menuitem", { name: "Client", exact: true }).click();
    await p.getByRole("menuitem", { name: "Budget", exact: true }).click();
    check(await p.getByRole("menuitem", { name: "Note", exact: true }).isDisabled(), "a limit of two");
    await p.keyboard.press("Escape");
    await p.getByRole("definition").filter({ hasText: "Acme" }).first().waitFor();
    await snap("board");
    await theme(p, "dark"); await snap("board-dark");
  }

  if (part === "rules") {
    await seedAll();
    const [other, target] = ["other", "target"];
    const { statuses, color, createdAt } = space;
    await put("spaces", other, { statuses, color, createdAt, name: "Events", order: Date.now(), createdBy: uid });
    await put("lists", target, { spaceId: other, folderId: null, name: "Venues", description: "", order: Date.now(), createdBy: uid });
    at("duplicate keeps the values");
    await p.goto(`${BASE}/w/${wid}/l/${first.id}?task=a`);
    await p.getByRole("button", { name: "Task options" }).click();
    await p.getByRole("menuitem", { name: "Duplicate" }).click();
    await until("copy", async () => { const c = (await task("Draft the brief (copy)"))?.custom; return c?.budget === 1200 && c.approved === true && c.channels.length === 2; });
    await until("copied subtask", async () => (await list("tasks")).filter((t) => t.title === "Find a studio" && t.custom?.budget === 300).length === 2);
    at("moving drops values of fields the other space lacks");
    await p.getByRole("button", { name: "Task options" }).click();
    await p.getByRole("menuitem", { name: "Move to another list" }).click();
    await p.getByRole("dialog", { name: "Move to another list" }).getByLabel("List").selectOption(target);
    await p.getByRole("button", { name: "Move task" }).click();
    await until("moved", async () => { const t = await task("Draft the brief"); return t.spaceId === other && !("approved" in t.custom) && t.custom.budget === 1200 && t.custom.client === "borealis"; });
    check((await list("tasks")).some((t) => t.id === "e" && t.spaceId === other && !("approved" in t.custom) && t.custom.budget === 300), "the subtask to move the same way");
    const s = p.getByRole("region", { name: "Custom fields" });
    await s.getByLabel("Budget").waitFor();
    check(await s.getByRole("checkbox", { name: "Approved" }).count() === 0, "no field from the old space");

    at("two people fill in different fields");
    const ben = await person("Ben Okafor", `ben.${id}@example.com`);
    await ben.signIn();
    const benId = await ben.evaluate(() => new Promise((res) => { const r = indexedDB.open("firebaseLocalStorageDb"); r.onsuccess = () => { const q = r.result.transaction("firebaseLocalStorage").objectStore("firebaseLocalStorage").getAll(); q.onsuccess = () => res(q.result[0]?.value?.uid); }; }));
    const ws = dec({ mapValue: { fields: (await http(W)).fields } });
    await http(W, { method: "PATCH", body: JSON.stringify({ fields: pack({ ...ws, memberIds: [uid, benId], roles: { [uid]: "owner", [benId]: "member" } }) }) });
    await put("members", benId, { name: "Ben Okafor", email: `ben.${id}@example.com`, photoURL: null, title: "", joinedAt: Date.now() });
    await ben.goto(`${BASE}/w/${wid}/l/${target}?task=a`);
    const bs = ben.getByRole("region", { name: "Custom fields" });
    await bs.getByLabel("Note").fill("From Ben");
    await s.getByLabel("Budget").fill("777");
    await Promise.all([ben.keyboard.press("Enter"), p.keyboard.press("Enter")]);
    await until("both kept", async () => { const c = (await task("Draft the brief")).custom; return c.budget === 777 && c.note === "From Ben"; });
    await s.getByLabel("Note").and(p.locator('[value="From Ben"]')).waitFor();
    at("only the creator or an admin edits a field");
    await seedField("bens", "Permit", "text", 9, { createdBy: benId });
    await ben.goto(`${BASE}/w/${wid}/settings?tab=fields`);
    await ben.getByRole("button", { name: "Edit Permit" }).waitFor();
    check(await ben.getByRole("button", { name: "Edit Budget" }).count() === 0, "no edit button for Ben");
    await ben.getByText("Made by Asha Rao").first().waitFor();
    await snap("read-only", ben);
    await ben.getByRole("button", { name: "Edit Permit" }).click();
    await ben.getByLabel("Name", { exact: true }).fill("Permit number");
    await ben.getByRole("button", { name: "Save field" }).click();
    await until("renamed by its creator", () => field("Permit number"));
  }
  console.log("OK", part, wid);
} catch (e) { console.log(`FAIL at "${step}"`, e.message.slice(0, 1500)); process.exitCode = 1; if (shot) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${shot}/fail-${i}.png` }).catch(() => {}); }
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
