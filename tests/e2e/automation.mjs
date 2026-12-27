// Repeating tasks, templates and automations. node tests/e2e/automation.mjs <repeat|templates|automations> [screenshot folder]
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const [part = "repeat", shot] = process.argv.slice(2);
const { browser, person, problems } = await launch();
const snap = async (page, name) => { if (shot) { await page.waitForTimeout(350); await page.screenshot({ path: `${shot}/${name}.png` }); } };
const dark = (page, on = true) => page.evaluate((d) => { document.documentElement.dataset.theme = d ? "dark" : "light"; }, on);
const phone = (page) => page.setViewportSize({ width: 390, height: 844 });
const wide = (page) => page.setViewportSize({ width: 1360, height: 850 });
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const fixed = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const must = (ok, what) => { if (!ok) throw new Error(what); };

const firstList = async (page) => { await page.locator('nav[aria-label="Workspace"] a[href*="/l/"]').first().click(); await page.waitForURL(/\/l\//); };
const newTask = async (page, title) => {
  await page.getByRole("button", { name: "New task" }).first().click();
  await page.getByLabel("Task title").fill(title);
  await page.getByRole("button", { name: "Create task" }).click();
  await page.getByText("Task created").first().waitFor();
};
const open = (page, title) => page.getByRole("button", { name: title, exact: true }).first().click();

async function repeat(page) {
  await firstList(page);
  await newTask(page, "Send weekly report");
  await open(page, "Send weekly report");
  const panel = page.getByRole("dialog", { name: /^Task:/ });
  await panel.getByRole("button", { name: /^Due date/ }).click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await panel.getByRole("button", { name: "Repeats: no" }).click();
  const box = page.getByRole("dialog", { name: "Repeat this task" });
  await box.getByLabel("How often").selectOption("weekly");
  const wd = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][day(1).getDay()];
  await box.getByRole("button", { name: wd }).click();
  await box.getByText(/the next one is due/).waitFor();
  await snap(page, "repeat-editor");
  await box.getByRole("button", { name: "Save" }).click();
  await panel.getByRole("button", { name: /^Repeats: Every week on/ }).waitFor();
  await panel.getByText(/Finish it today and the next one is due/).waitFor();
  await snap(page, "repeat-panel");
  await dark(page); await panel.getByRole("button", { name: /^Repeats/ }).click(); await snap(page, "repeat-dark"); await page.keyboard.press("Escape"); await dark(page, false);
  await phone(page); await panel.getByRole("button", { name: /^Repeats/ }).click(); await snap(page, "repeat-phone"); must(await fixed(page), "the panel is wider than a phone"); await page.keyboard.press("Escape"); await wide(page);
  await panel.getByRole("button", { name: "Close task" }).click();
  await page.getByText("Repeats: Every week on").first().waitFor({ state: "attached" });
  // Finish, undo, finish: one next task each time.
  const rows = () => page.getByRole("button", { name: "Send weekly report", exact: true }).count();
  const finish = async () => { await page.getByRole("button", { name: "Status: To do" }).first().click(); await page.getByRole("menuitem", { name: "Done" }).click(); };
  await finish();
  await page.getByText(/repeats. The next one is due/).waitFor();
  await snap(page, "repeat-done");
  await page.getByRole("button", { name: /Done/ }).first().click();
  await page.getByRole("button", { name: "Status: Done" }).first().click();
  await page.getByRole("menuitem", { name: "To do" }).click();
  await page.waitForTimeout(1500);
  must((await rows()) === 1, `after reopening there are ${await rows()} rows`);
  await finish();
  await page.waitForTimeout(1500);
  must((await rows()) === 2, `after finishing again there are ${await rows()} rows`);
  await page.getByRole("button", { name: "Board" }).click();
  await page.waitForTimeout(800);
  must((await rows()) === 2, `the board shows ${await rows()} cards, not the old and the new one`);
  await snap(page, "repeat-board");
}

async function templates(page) {
  await firstList(page);
  await page.getByRole("button", { name: "New task" }).first().click();
  await page.getByRole("button", { name: "Use a template" }).click();
  await page.getByRole("button", { name: /^Reel edit/ }).click();
  await snap(page, "templates-task");
  await page.getByRole("button", { name: "Use Reel edit" }).click();
  await page.getByLabel("Task title").fill("Diwali reel");
  await page.getByText(/From the template Reel edit/).waitFor();
  await snap(page, "templates-newtask");
  await page.getByRole("button", { name: "Create task" }).click();
  await page.getByText("Task created").waitFor();
  await open(page, "Diwali reel");
  const panel = page.getByRole("dialog", { name: /^Task:/ });
  await panel.getByText("Rough cut").waitFor();
  await panel.getByText("Cover image picked").waitFor();
  await panel.getByRole("button", { name: "Task options" }).click();
  await page.getByRole("menuitem", { name: "Save as template" }).click();
  await page.getByLabel("Template name").fill("Festival reel");
  await snap(page, "templates-save");
  await page.getByRole("button", { name: "Save template" }).click();
  await page.getByText("Template saved.", { exact: false }).waitFor();
  await panel.getByRole("button", { name: "Close task" }).click();
  // Manage: rename and delete.
  await page.getByRole("button", { name: "New task" }).first().click();
  await page.getByRole("button", { name: "Use a template" }).click();
  await page.getByRole("button", { name: "Options for Festival reel" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByLabel("Template name").fill("Festival video");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Options for Festival video" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete template" }).click();
  await page.getByRole("button", { name: "Options for Festival video" }).waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Options for Reel edit" }).waitFor(); // the starter is ours now
  await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  // The forced click below would otherwise land on a box that is still closing.
  await page.getByRole("dialog").first().waitFor({ state: "detached" });
  // A list from a starter, then that list as a template.
  const nav = page.locator('nav[aria-label="Workspace"]');
  const space = nav.getByRole("button", { name: /^Options for / }).first();
  await space.click({ force: true });
  await page.getByRole("menuitem", { name: "New list" }).click();
  await page.getByLabel("Start with").selectOption({ label: "Logo project" });
  await snap(page, "templates-newlist");
  await dark(page); await phone(page); await page.getByRole("button", { name: "Browse templates" }).click(); await snap(page, "templates-phone-dark"); must(await fixed(page), "the picker is wider than a phone");
  await page.getByRole("button", { name: "Back" }).click(); await wide(page); await dark(page, false);
  await page.getByRole("button", { name: "Create list" }).click();
  await page.getByRole("heading", { name: "Logo project" }).waitFor();
  await page.getByRole("button", { name: "Draw three directions", exact: true }).waitFor();
  await snap(page, "templates-list");
  await nav.getByRole("button", { name: "Options for Logo project" }).click({ force: true });
  await page.getByRole("menuitem", { name: "Save as template" }).click();
  await page.getByText(/Saves 7 tasks, 3 subtasks/).waitFor();
  await page.getByLabel("Template name").fill("Our logo plan");
  await page.getByRole("button", { name: "Save template" }).click();
  await page.getByText("Template saved.", { exact: false }).first().waitFor();
}

async function automations(page) {
  await firstList(page);
  await newTask(page, "Cut the trailer");
  const wid = page.url().split("/w/")[1].split("/")[0];
  await page.locator('nav[aria-label="Workspace"]').getByRole("link", { name: "Automations" }).click();
  await page.getByText("Let routine steps run by themselves").waitFor();
  await snap(page, "auto-empty");
  await page.getByRole("button", { name: /^Post in #general/ }).click();
  const dlg = page.getByRole("dialog", { name: "New automation" });
  await dlg.getByRole("button", { name: "Add an action" }).click();
  const second = dlg.getByRole("group", { name: "Action 2" });
  await second.getByLabel("What to do").selectOption("addTag");
  await dlg.getByRole("button", { name: "Turn on" }).click();
  await dlg.getByText("Type a tag.").waitFor();
  await snap(page, "auto-errors");
  await second.getByLabel("Tag", { exact: true }).fill("shipped");
  await dlg.getByRole("button", { name: "Add an action" }).click();
  const third = dlg.getByRole("group", { name: "Action 3" });
  await third.getByLabel("What to do").selectOption("comment");
  await third.getByLabel("Text").fill("Nice work.");
  await dlg.getByRole("button", { name: "Add a condition" }).click();
  await dlg.getByRole("group", { name: "Condition 1" }).getByLabel("Property").selectOption("assignee");
  await snap(page, "auto-builder");
  await dark(page); await phone(page); await snap(page, "auto-builder-phone-dark"); must(await fixed(page), "the builder is wider than a phone"); await wide(page); await dark(page, false);
  await dlg.getByRole("button", { name: "Turn on" }).click();
  await page.getByText(/is finished and nobody is assigned/).waitFor();
  // A due-date one, to see the honest note.
  await page.getByRole("button", { name: "New automation" }).click();
  const two = page.getByRole("dialog", { name: "New automation" });
  await two.getByLabel("Name").fill("Follow up");
  await two.getByLabel("What happens").selectOption("due");
  await two.getByText(/only runs while the scheduled job is running/).waitFor();
  await two.getByLabel("Before or after").selectOption("after");
  await two.getByLabel("Days", { exact: true }).fill("2");
  await two.getByLabel("Text").fill("This is two days late.");
  await two.getByRole("button", { name: "Turn on" }).click();
  await page.getByText(/2 days after the due date, when a task/i).waitFor();
  await page.getByText(/only run while the scheduled job is running/).waitFor();
  await snap(page, "auto-list");
  await page.getByRole("button", { name: "Options for Follow up" }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await page.getByText("Follow up (copy)", { exact: true }).waitFor();
  must((await page.getByRole("switch", { name: "Follow up (copy) is off" }).count()) === 1, "a copy starts switched off");
  await page.getByRole("button", { name: "Options for Follow up (copy)" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete automation" }).click();
  await page.getByText("Follow up (copy)", { exact: true }).waitFor({ state: "detached" });
  // Finish the task and see it act.
  await firstList(page);
  await page.getByRole("button", { name: "Status: To do" }).first().click();
  await page.getByRole("menuitem", { name: "Done" }).click();
  await page.waitForTimeout(2500); // automations run in this page, right after the change
  await page.goto(`${BASE}/w/${wid}/chat`);
  await page.getByRole("link", { name: /general/ }).first().click();
  await page.getByText("This one is done.").first().waitFor();
  await page.getByText("Sent by the automation “Finished work”.").first().waitFor();
  await snap(page, "auto-chat");
  await page.getByRole("link", { name: "Cut the trailer" }).waitFor();
  await page.goto(`${BASE}/w/${wid}/automations`);
  await page.getByText("Follow up", { exact: true }).waitFor();
  await dark(page); await snap(page, "auto-list-dark"); await phone(page); await snap(page, "auto-list-phone-dark"); must(await fixed(page), "the page is wider than a phone"); await dark(page, false); await snap(page, "auto-list-phone");
}

try {
  const id = stamp();
  const asha = await person("Asha Rao", `asha.${id}@example.com`);
  await newWorkspace(asha, `Auto ${part}`);
  await { repeat, templates, automations }[part](asha);
  console.log("OK", part);
} catch (e) {
  console.log("FAIL", e.message.slice(0, 1500));
  process.exitCode = 1;
  if (shot) for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${shot}/FAIL-${part}.png` }).catch(() => {});
}
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
