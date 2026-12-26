// Docs, time and reports. Usage: node tests/e2e/docs-time-reports.mjs [screenshot folder]
import { readFile } from "node:fs/promises";
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";

const shot = process.argv[2];
const { browser, person, problems } = await launch();
const snap = (page, name) => shot && page.screenshot({ path: `${shot}/${name}.png` });
const failures = [];
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failures.push(what); };
const step = (what) => console.log(`-- ${what}`);

const DOCS = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const enc = (v) => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : typeof v === "object" ? { mapValue: { fields: fields(v) } } : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v } : { integerValue: String(v) };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
/** Writes straight to the emulator, for history that the app itself cannot backdate. */
async function seed(wid, path, data) {
  const r = await fetch(`${DOCS}/workspaces/${wid}/${path}`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: fields(data) }) });
  if (!r.ok) throw new Error(`seed ${path}: ${await r.text()}`);
}
const read = async (wid, name) => (await (await fetch(`${DOCS}/workspaces/${wid}/${name}?pageSize=300`, { headers: { Authorization: "Bearer owner" } })).json()).documents ?? [];
const DAY = 86_400_000;
const key = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

try {
  const id = stamp();
  const asha = await person("Asha Rao", `asha.${id}@example.com`);
  const wid = await newWorkspace(asha, "Northwind Studio");
  const uid = await asha.evaluate(() => 0).then(async () => (await read(wid, "members"))[0].name.split("/").pop());
  const saved = (page) => page.getByTestId("save-state").filter({ hasText: /^Saved$/, visible: true }).waitFor();
  const box = (page) => page.getByRole("textbox", { name: "Page text" });

  step("reports, empty workspace");
  await asha.goto(`${BASE}/w/${wid}/reports`);
  await asha.getByText("Nothing to report yet").waitFor();
  await snap(asha, "reports-empty");

  step("docs");
  await asha.goto(`${BASE}/w/${wid}/docs`);
  await asha.getByRole("button", { name: "Write the first page" }).click();
  await asha.waitForURL(/\/docs\/[\w-]+/);
  await asha.getByRole("textbox", { name: "Page title" }).fill("Launch brief");
  await box(asha).click();
  await asha.keyboard.type("Plan for the spring launch.\n\n- [ ] Book the studio\nSend invites\n\n");
  check((await box(asha).inputValue()).includes("- [ ] Send invites"), "Enter continues a checklist");
  await asha.keyboard.type("Very important");
  await asha.keyboard.press("Shift+Home");
  await asha.keyboard.press("Control+b");
  check((await box(asha).inputValue()).endsWith("**Very important**"), "Ctrl+B makes the selection bold");
  await asha.keyboard.press("Control+z");
  check((await box(asha).inputValue()).endsWith("\nVery important"), "Ctrl+Z undoes formatting");
  await saved(asha);
  await asha.reload();
  await asha.getByRole("heading", { name: "Launch brief" }).waitFor();
  check(true, "text survives a reload, written page opens in Read");
  await asha.getByRole("checkbox", { name: "Book the studio" }).click();
  await saved(asha);
  check((await read(wid, "docs"))[0].fields.content.stringValue.includes("- [x] Book the studio"), "checkbox in Read mode is saved");
  await asha.getByRole("button", { name: "Side by side" }).click();
  await box(asha).waitFor();
  await snap(asha, "docs-split");
  const firstUrl = asha.url();

  step("nest, rename, move, search");
  await asha.getByRole("button", { name: "Page options" }).click();
  await asha.getByRole("menuitem", { name: "Add a page inside" }).click();
  await asha.waitForURL((u) => u.href !== firstUrl && /docs\/[\w-]+/.test(u.pathname));
  await asha.getByRole("textbox", { name: "Page title" }).fill("Guest list");
  await box(asha).fill("Invite the zebra team.");
  // Leave at once: the pending text has to be saved on the way out.
  await asha.getByRole("navigation", { name: "Pages", exact: true }).getByRole("link", { name: "Launch brief" }).click();
  await asha.waitForURL(firstUrl);
  await asha.waitForTimeout(700);
  check((await read(wid, "docs")).some((d) => d.fields.content.stringValue === "Invite the zebra team." && d.fields.title.stringValue === "Guest list"), "text is saved when leaving right after typing");
  const pages = asha.getByRole("navigation", { name: "Pages", exact: true });
  await pages.getByRole("searchbox").fill("zebra");
  await pages.getByText("1 page").waitFor();
  check(await pages.getByRole("link", { name: /Guest list/ }).isVisible(), "search finds text inside a page");
  await pages.getByRole("button", { name: "Clear search" }).click();
  await pages.getByRole("link", { name: "Guest list" }).hover();
  await pages.getByRole("button", { name: "Options for Guest list" }).click();
  await asha.getByRole("menuitem", { name: "Rename" }).click();
  await asha.getByLabel("Page title").last().fill("Guests");
  await asha.getByRole("button", { name: "Rename", exact: true }).click();
  await pages.getByRole("link", { name: "Guests" }).hover();
  await pages.getByRole("button", { name: "Options for Launch brief" }).click();
  await asha.getByRole("menuitem", { name: "Move" }).click();
  check((await asha.getByLabel("Put it inside").locator("option").count()) === 1, "a page cannot be moved into its own subpage");
  await asha.getByRole("button", { name: "Cancel" }).click();

  step("two people editing");
  const email = `ben.${id}@example.com`;
  await seed(wid, `invites/${email}`, { email, role: "member", workspaceId: wid, workspaceName: "Northwind Studio", invitedBy: uid, invitedByName: "Asha Rao", createdAt: new Date() });
  const ben = await person("Ben Cole", email);
  await ben.signIn();
  await ben.getByRole("button", { name: /join|accept/i }).first().click();
  await ben.waitForURL(/\/w\//);
  await ben.goto(firstUrl);
  await ben.getByRole("button", { name: "Write", exact: true }).click();
  await box(ben).waitFor();
  await asha.getByRole("button", { name: "Write", exact: true }).click();
  await box(asha).fill("Asha wrote this.");
  await saved(asha);
  await ben.waitForFunction(() => [...document.querySelectorAll("textarea")].some((t) => t.value === "Asha wrote this."));
  check(true, "a saved change shows up live for someone else");
  // Both type inside the same autosave window.
  await Promise.all([box(asha).fill("Asha's second version."), ben.waitForTimeout(350).then(() => box(ben).fill("Ben's version."))]);
  await Promise.race([ben, asha].map((p) => p.getByText("Your text is not saved. Choose which version to keep.").waitFor()));
  const loser = (await ben.getByRole("button", { name: "Keep mine, replace theirs" }).count()) ? ben : asha;
  await loser.getByRole("button", { name: "See their version" }).click();
  await snap(loser, "docs-conflict");
  const stored = (await read(wid, "docs")).map((d) => d.fields.content.stringValue);
  check(stored.includes(loser === ben ? "Asha's second version." : "Ben's version."), "the other person's text was not overwritten");
  await loser.getByRole("button", { name: "Keep mine, replace theirs" }).click();
  await saved(loser);
  check((await read(wid, "docs")).some((d) => d.fields.content.stringValue === (loser === ben ? "Ben's version." : "Asha's second version.")), "keep mine saves my text");

  step("offline");
  await asha.context().setOffline(true);
  await box(asha).fill("Written on the train.");
  await asha.getByText("Not saved. Trying again soon.").waitFor({ timeout: 30_000 });
  await asha.context().setOffline(false);
  await saved(asha);
  check((await read(wid, "docs")).some((d) => d.fields.content.stringValue === "Written on the train."), "text written offline is saved once the connection is back");

  step("download and delete");
  await asha.getByRole("button", { name: "Page options" }).click();
  const [md] = await Promise.all([asha.waitForEvent("download"), asha.getByRole("menuitem", { name: "Download .md" }).click()]);
  check(md.suggestedFilename() === "Launch brief.md" && (await readFile(await md.path(), "utf8")).startsWith("# Launch brief"), "downloads Launch brief.md");
  await asha.getByRole("button", { name: "Page options" }).click();
  await asha.getByRole("menuitem", { name: "Delete page" }).click();
  await asha.getByRole("button", { name: "Delete page" }).click();
  await asha.getByRole("heading", { name: "Recently edited" }).waitFor();
  const left = await read(wid, "docs");
  check(left.length === 1 && "nullValue" in left[0].fields.parentId, "deleting a page moves its subpage up");
  await snap(asha, "docs-recent");
  await ben.getByText("This page is gone").waitFor();

  step("seed history");
  const list = (await read(wid, "lists"))[0];
  const listId = list.name.split("/").pop();
  const spaceId = list.fields.spaceId.stringValue;
  const benId = (await read(wid, "members")).map((m) => m.name.split("/").pop()).find((m) => m !== uid);
  const now = Date.now();
  const names = ["Book studio", "Edit reel", "Write caption", "Review budget", "Print posters", "Call venue", "Order badges", "Draft press note", "Plan shoot", "Send invoice", "Collect feedback", "Update site"];
  await Promise.all(names.map((title, i) => {
    const done = i % 3 === 0;
    return seed(wid, `tasks/seed${i}`, {
      listId, spaceId, parentId: null, title, description: "", statusId: done ? "done" : ["todo", "doing", "review"][i % 3 ? i % 2 + (i > 8 ? 1 : 0) : 0], priority: null, assigneeIds: i === 5 ? [] : i % 2 ? [uid] : [uid, benId], tags: [],
      startDate: null, dueDate: i % 4 === 1 ? key(now - 3 * DAY) : key(now + i * DAY), estimateMinutes: i % 2 ? 90 : null, checklist: [], links: [], blockedBy: [], order: i, commentCount: 0, createdBy: uid,
      createdAt: new Date(now - (24 - i * 2) * DAY), updatedAt: new Date(now - DAY), completedAt: done ? now - (12 - i) * DAY : null,
    });
  }));
  await Promise.all([1, 2, 3, 4, 6, 8, 9].flatMap((n) => [uid, ...(n % 2 ? [benId] : [])].map((u) => seed(wid, `updates/${key(now - n * DAY)}_${u}`, { day: key(now - n * DAY), authorId: u, done: "x", today: "y", blockers: "", mood: null, taskIds: [], reactions: {}, createdAt: new Date(), updatedAt: new Date() }))));
  await Promise.all([uid, benId].map((u) => fetch(`${DOCS}/workspaces/${wid}/members/${u}?updateMask.fieldPaths=joinedAt`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: { joinedAt: { timestampValue: new Date(now - 40 * DAY).toISOString() } } }) })));
  const post = { body: "", remindedAt: null, channelId: null, ownerId: uid, mediaUrl: "", createdBy: uid, createdAt: new Date(), updatedAt: new Date() };
  await seed(wid, "posts/p1", { ...post, title: "Teaser", platforms: ["instagram", "x"], status: "published", scheduledAt: null, publishedAt: now - 2 * DAY });
  await seed(wid, "posts/p2", { ...post, title: "Launch day", platforms: ["instagram"], status: "scheduled", scheduledAt: now + 2 * DAY, publishedAt: null });
  await seed(wid, "timeEntries/t1", { userId: benId, taskId: "seed1", note: "=HYPERLINK(\"http://evil\")", day: key(now), startedAt: now - DAY, endedAt: now, minutes: 75 });

  step("time");
  await asha.goto(`${BASE}/w/${wid}/time`);
  await asha.getByText("No time logged this week").waitFor();
  await asha.getByLabel("What are you working on?").fill("Cutting the reel");
  await asha.getByRole("button", { name: "Task: No task" }).click();
  await asha.getByLabel("Find a task").fill("reel");
  await asha.getByRole("menuitem", { name: "Edit reel" }).click();
  await asha.getByRole("button", { name: "Start timer" }).click();
  const clock = asha.getByRole("timer");
  await clock.waitFor();
  const t1 = await clock.textContent();
  await asha.waitForTimeout(2100);
  check((await clock.textContent()) !== t1, `the clock runs (${t1} to ${await clock.textContent()})`);
  await asha.getByRole("button", { name: "Stop", exact: true }).click();
  await asha.getByRole("button", { name: "Start timer" }).waitFor();
  await asha.getByRole("button", { name: "Log time" }).first().click();
  await asha.getByLabel("Time spent").fill("soon");
  await asha.getByRole("dialog").getByRole("button", { name: "Log time" }).click();
  await asha.getByText("Type a time up to 24 hours").waitFor();
  await asha.getByLabel("Time spent").fill("1h 30m");
  await asha.getByLabel("Note (optional)").fill("Storyboard");
  await snap(asha, "time-dialog");
  await asha.getByRole("dialog").getByRole("button", { name: "Log time" }).click();
  await asha.getByRole("button", { name: "Edit 1h 30m on No task" }).click();
  await asha.getByLabel("Time spent").fill("2.5h");
  await asha.getByRole("button", { name: "Save", exact: true }).click();
  await asha.getByRole("button", { name: "Edit 2h 30m on No task" }).waitFor();
  await asha.getByRole("row", { name: /^Total/ }).getByText("2h 31m").last().waitFor();
  check(true, "manual entry, edit and week total (2h 31m)");
  await snap(asha, "time-week");
  await asha.getByRole("button", { name: "Delete 1m on Edit reel" }).click();
  await asha.getByRole("button", { name: "Delete entry" }).click();
  await asha.getByRole("button", { name: "Delete 1m on Edit reel" }).waitFor({ state: "detached" });
  await asha.getByRole("button", { name: "Previous week" }).click();
  await asha.getByText("No time logged this week").waitFor();
  await asha.getByRole("button", { name: "This week" }).click();
  await asha.getByRole("button", { name: "Team", exact: true }).click();
  await asha.getByRole("row", { name: /Ben Cole/ }).getByText("1h 15m").first().waitFor();
  await snap(asha, "time-team");
  const [csv] = await Promise.all([asha.waitForEvent("download"), asha.getByRole("button", { name: "Export CSV" }).click()]);
  const text = await readFile(await csv.path(), "utf8");
  check(text.includes(`"'=HYPERLINK(""http://evil"")"`) && text.includes("Storyboard,150,2.5"), "CSV has the hours and neutralises formulas");

  step("reports");
  await asha.goto(`${BASE}/w/${wid}/reports`);
  await asha.getByRole("region", { name: "Open work by status" }).waitFor();
  await asha.locator('[aria-busy="false"]').waitFor();
  const openRow = asha.getByRole("region", { name: "Overdue by person" }).getByRole("button", { name: /^Asha Rao/ });
  check(/: 1\./.test(await openRow.getAttribute("aria-label")), `overdue for Asha: ${await openRow.getAttribute("aria-label")}`);
  await snap(asha, "reports-top");
  await openRow.click();
  await asha.getByRole("dialog", { name: "Asha Rao: overdue tasks" }).waitFor();
  await snap(asha, "reports-tasks");
  await asha.keyboard.press("Escape");
  const line = asha.getByRole("slider");
  await line.scrollIntoViewIfNeeded();
  await line.focus();
  await asha.keyboard.press("ArrowLeft");
  check(/created, \d+ finished/.test(await line.getAttribute("aria-valuetext")), `line chart reads out: ${await line.getAttribute("aria-valuetext")}`);
  await snap(asha, "reports-middle");
  await asha.getByRole("button", { name: "Show Created and finished as a table" }).click();
  check((await asha.getByRole("region", { name: "Created and finished" }).getByRole("row").count()) === 31, "table view has one row per day");
  await asha.getByRole("region", { name: "Posts" }).scrollIntoViewIfNeeded();
  await snap(asha, "reports-bottom");
  await asha.getByRole("button", { name: "7 days" }).click();
  await asha.getByRole("region", { name: "Finished per day" }).waitFor();
  await asha.getByRole("button", { name: "90 days" }).click();
  await asha.locator('[aria-busy="false"]').waitFor();
  await asha.getByRole("region", { name: "Finished per week" }).scrollIntoViewIfNeeded();
  await snap(asha, "reports-90");

  step("phone width and dark theme");
  await asha.setViewportSize({ width: 390, height: 844 });
  const wide = () => asha.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll("main .overflow-y-auto")].some((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1));
  check(!(await wide()), "reports fit 390px");
  await asha.evaluate(() => { document.querySelector('[aria-busy]').parentElement.scrollTop = 0; });
  await snap(asha, "phone-reports");
  await asha.goto(`${BASE}/w/${wid}/time`);
  await asha.getByRole("table").waitFor();
  check(!(await wide()), "time fits 390px");
  await snap(asha, "phone-time");
  await asha.goto(`${BASE}/w/${wid}/docs`);
  await asha.getByRole("link", { name: /Guests/ }).click();
  await asha.getByRole("button", { name: "Write", exact: true }).click();
  check(!(await wide()), "docs fit 390px");
  await snap(asha, "phone-doc");
  await asha.setViewportSize({ width: 1360, height: 850 });
  await asha.evaluate(() => { document.documentElement.dataset.theme = "dark"; localStorage.setItem("gm-theme", "dark"); });
  await asha.goto(`${BASE}/w/${wid}/reports`);
  await asha.locator('[aria-busy="false"]').waitFor();
  await asha.getByRole("slider").scrollIntoViewIfNeeded();
  await asha.getByRole("slider").focus();
  await snap(asha, "dark-reports");
  console.log("workspace", wid);
} catch (e) { failures.push(e.message.slice(0, 1500)); console.log("FAIL", e.message.slice(0, 1500)); for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await snap(p, `failure-${i}`); }
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
if (failures.length) { console.log(`${failures.length} failed`); process.exitCode = 1; }
await browser.close();
