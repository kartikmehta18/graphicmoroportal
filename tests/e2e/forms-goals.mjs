// node tests/e2e/forms-goals.mjs forms|goals [screenshot folder]
import assert from "node:assert/strict";
import { BASE, launch, newWorkspace, stamp } from "./helpers.mjs";

const [part = "forms", shot] = process.argv.slice(2);
const { browser, person, problems } = await launch();
const snap = async (page, name, opts = {}) => { if (shot) await page.screenshot({ path: `${shot}/${name}.png`, ...opts }); };
const theme = async (page, t) => {
  await page.evaluate((v) => { if (v === "dark") document.documentElement.dataset.theme = "dark"; else delete document.documentElement.dataset.theme; }, t);
  await page.waitForTimeout(300); // colors fade
};
const noOverflow = async (page, where) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, `${where} scrolls sideways`);
/** Light, dark and phone pictures of the same page. */
const trio = async (page, name) => {
  if (!shot) return;
  await snap(page, `${name}-light`);
  await theme(page, "dark"); await snap(page, `${name}-dark`);
  await page.setViewportSize({ width: 390, height: 844 });
  await snap(page, `${name}-phone-dark`);
  await theme(page, "light"); await snap(page, `${name}-phone`);
  await noOverflow(page, name);
  await page.setViewportSize({ width: 1360, height: 850 });
};

async function forms() {
  const id = stamp();
  const asha = await person("Asha Rao", `asha.${id}@example.com`);
  const wid = await newWorkspace(asha, "Northwind Studio");
  await asha.goto(`${BASE}/w/${wid}/forms`);
  await asha.getByText("Collect requests with a form").waitFor();
  await asha.getByRole("button", { name: "New form" }).first().click();
  await asha.getByRole("textbox", { name: "Title" }).fill("Website request");
  await asha.getByRole("button", { name: "Create form" }).click();
  await asha.waitForURL(/\/forms\/[\w-]+$/);
  const fid = asha.url().split("/").at(-1);
  await asha.getByRole("textbox", { name: "Introduction (optional)" }).fill("Tell us what you need. We answer within **two days**.");

  const add = async (label, type, to, more) => {
    await asha.getByRole("button", { name: "Add question" }).click();
    await asha.getByRole("textbox", { name: "Question", exact: true }).fill(label);
    await asha.getByLabel("Kind of answer").selectOption({ label: type });
    if (to) await asha.getByLabel("Where the answer goes").selectOption(to);
    await more?.();
  };
  await add("Your email", "Email address", null, () => asha.getByRole("switch", { name: "An answer is required" }).click());
  await add("When do you need it?", "Date", "dueDate");
  await add("How urgent is it?", "Pick one", "priority");
  await add("Which parts?", "Pick several", null, () => asha.getByLabel("Choices, one per line").fill("Design\nText\nPhotos"));
  await asha.getByLabel("Choices, one per line").scrollIntoViewIfNeeded(); await trio(asha, "question");
  await add("Old question", "Number");
  await asha.getByRole("button", { name: "Remove Old question" }).click();
  // Keyboard: move the last question one place up.
  await asha.getByRole("button", { name: "Move Which parts?", exact: true }).focus();
  await asha.keyboard.press("Space"); await asha.waitForTimeout(250);
  await asha.keyboard.press("ArrowUp"); await asha.waitForTimeout(250);
  await asha.keyboard.press("Space"); await asha.waitForTimeout(250);
  const order = await asha.locator("ol button[aria-expanded]").allInnerTexts();
  assert.match(order.join("|"), /Which parts\?[^|]*\|How urgent/s, `order: ${order}`);
  await asha.getByRole("button", { name: /^Assigned to|^Assignees/ }).click();
  await asha.getByRole("menuitem", { name: "Asha Rao" }).click();
  await asha.keyboard.press("Escape");
  await asha.getByRole("button", { name: "Save form" }).click();
  await asha.getByText("Form saved", { exact: true }).waitFor();
  await trio(asha, "builder");

  // Somebody without an account, first while the form is still closed.
  const guest = await person("Guest", "none", { width: 390, height: 844 });
  await guest.goto(`${BASE}/f/${wid}/${fid}`);
  await guest.getByRole("heading", { name: "This form is closed" }).waitFor();
  await snap(guest, "public-closed");
  const closed = await (await guest.request.get(`${BASE}/api/form/${wid}/${fid}`)).text();
  assert.equal(closed, await (await guest.request.get(`${BASE}/api/form/${wid}/nothinghere`)).text());
  await asha.getByRole("switch", { name: "Accept answers" }).click();
  await asha.getByText("Form is open. Anyone with the link can answer.").waitFor();

  await guest.reload();
  await guest.getByRole("heading", { name: "Website request" }).waitFor();
  assert.ok(guest.url().includes("/f/"), "a visitor was sent away");
  assert.match(await guest.locator('meta[name="robots"]').getAttribute("content"), /noindex/);
  const body = await guest.locator("body").innerText();
  for (const secret of ["Northwind", "Asha", "Tasks"]) assert.ok(!body.includes(secret), `the public page shows ${secret}`);
  await guest.getByRole("button", { name: "Send answers" }).click();
  await guest.getByText("Answer this question.").first().waitFor();
  assert.equal(await guest.evaluate(() => document.activeElement?.closest("div")?.querySelector("label")?.textContent), "What do you need?");
  await snap(guest, "public-errors-phone", { fullPage: true });
  await guest.getByLabel("What do you need?").fill("New landing page");
  await guest.getByLabel("Tell us more").fill("@[Asha Rao](x) see [your bank](https://evil.example)\n# Big");
  await guest.getByLabel("Your email").fill("kim@example.com");
  await guest.getByLabel("When do you need it?").fill("2027-05-04");
  await guest.getByLabel("Design").check(); await guest.getByLabel("Photos").check();
  await guest.getByLabel("High").check();
  await noOverflow(guest, "public form");
  await theme(guest, "dark"); await snap(guest, "public-phone-dark", { fullPage: true }); await theme(guest, "light");
  await snap(guest, "public-phone", { fullPage: true });
  await guest.setViewportSize({ width: 1360, height: 850 }); await snap(guest, "public-desktop");
  await guest.getByRole("button", { name: "Send answers" }).click();
  await guest.getByRole("heading", { name: "Your answers were sent" }).waitFor();
  await snap(guest, "public-sent");

  await asha.getByRole("button", { name: "Answers (1)" }).click();
  await trio(asha, "answers");
  await asha.getByRole("button", { name: /New landing page/ }).click();
  const panel = asha.getByRole("dialog", { name: "Task: New landing page" });
  await panel.getByText("your bank").waitFor();
  assert.equal(await panel.getByRole("link", { name: "your bank" }).count(), 0, "an answer made a disguised link");
  assert.equal(await panel.locator("blockquote h1, .bg-sun-soft:has-text('@Asha')").count(), 0, "an answer made a mention or heading");
  await panel.getByLabel("Priority: High").waitFor();
  await snap(asha, "task");
  await asha.keyboard.press("Escape");
  await asha.goto(`${BASE}/w/${wid}/inbox`);
  await asha.getByText("New form answer: New landing page").waitFor();
  await asha.goto(`${BASE}/w/${wid}/forms`);
  await asha.getByText("1 answer").waitFor();
  await trio(asha, "forms-list");
  await asha.getByRole("link", { name: /Website request/ }).click();

  // Closing while a visitor is typing.
  await guest.getByRole("button", { name: "Send another answer" }).click();
  await guest.getByLabel("What do you need?").fill("Too late"); await guest.getByLabel("Your email").fill("kim@example.com");
  await asha.getByRole("switch", { name: "Accept answers" }).click();
  await asha.getByText("Form is closed.").waitFor();
  await guest.getByRole("button", { name: "Send answers" }).click();
  await guest.getByText("This form was closed while you were filling it in").waitFor();
  await asha.getByRole("button", { name: "Form options" }).click();
  await asha.getByRole("menuitem", { name: "Delete form" }).click();
  await asha.getByRole("dialog").getByRole("button", { name: "Delete form" }).click();
  await asha.getByText("Collect requests with a form").filter({ visible: true }).waitFor();
}

async function goals() {
  const id = stamp();
  const asha = await person("Asha Rao", `asha.${id}@example.com`);
  const wid = await newWorkspace(asha, "Northwind Studio");
  for (const t of ["Write brief", "Book venue"]) {
    await asha.getByRole("button", { name: "New task" }).first().click();
    await asha.getByLabel("Task title").fill(t);
    await asha.getByRole("button", { name: "Create task" }).click();
    await asha.getByRole("dialog").waitFor({ state: "detached" });
  }
  await asha.goto(`${BASE}/w/${wid}/goals`);
  await asha.getByText("Decide what you are working toward").waitFor();
  await asha.getByRole("button", { name: "New goal" }).first().click();
  await asha.getByRole("textbox", { name: "Goal", exact: true }).fill("Grow the studio");
  await asha.getByRole("textbox", { name: /Why it matters/ }).fill("More steady clients, less last-minute work.");
  await asha.getByRole("button", { name: /^Due date/ }).click();
  await asha.getByRole("button", { name: "In a week" }).click();
  await snap(asha, "goal-dialog");
  await asha.getByRole("button", { name: "Create goal" }).click();
  await asha.waitForURL(/\?goal=/);

  const target = async (kind, name, fields = {}, after) => {
    await asha.getByRole("button", { name: "Add target" }).first().click();
    const d = asha.getByRole("dialog", { name: "Add a target" });
    await d.getByRole("button", { name: kind }).click();
    await d.getByRole("textbox", { name: "Target", exact: true }).fill(name);
    for (const [k, v] of Object.entries(fields)) await d.getByLabel(k, { exact: false }).first().fill(v);
    await after?.(d);
    await d.getByRole("button", { name: "Add target" }).click();
    await d.waitFor({ state: "detached" });
  };
  const bar = (name) => asha.getByRole("progressbar", { name });
  const reads = async (name, value) => { for (let i = 0; i < 40; i++) { if ((await bar(name).getAttribute("aria-valuenow")) === value) return; await asha.waitForTimeout(150); } assert.fail(`${name}: ${await bar(name).getAttribute("aria-valuenow")}, expected ${value}`); };
  const report = async (page, name, value, note) => {
    await page.getByRole("button", { name: `Update ${name}` }).click();
    await page.getByLabel(/Where it stands now/).fill(value);
    if (note) await page.getByLabel("Note (optional)").fill(note);
    await page.getByRole("button", { name: "Save update" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
  };
  await target("Number", "Subscribers", { Start: "0", Reach: "1,000", Unit: "people" });
  await target("Number", "Open complaints", { Start: "20", Reach: "5" }, (d) => d.getByText("Going down from 20 to 5.").waitFor());
  await target("Number", "Team size", { Start: "6", Reach: "6" }, (d) => d.getByText(/counts as reached only while the value is exactly 6/).waitFor());
  await target("Money", "Monthly sales", { Start: "0", Reach: "200000" });
  await target("Yes or no", "Sign the lease");
  await target("Finished tasks", "Launch tasks", {}, (d) => d.getByLabel("Tasks").check());
  await reads("Progress of Team size", "100");
  await report(asha, "Open complaints", "11", "Two big ones closed");
  await reads("Progress of Open complaints", "60");
  await asha.getByText("Two big ones closed").waitFor();

  // Two people report different targets at the same moment.
  const ravi = await asha.context().newPage();
  ravi.on("pageerror", (e) => problems.push(e.message));
  await ravi.goto(asha.url());
  await ravi.getByRole("button", { name: "Update Monthly sales" }).click(); await ravi.getByLabel(/Where it stands now/).fill("50000");
  await asha.getByRole("button", { name: "Update Subscribers" }).click(); await asha.getByLabel(/Where it stands now/).fill("250");
  await Promise.all([ravi, asha].map((p) => p.getByRole("button", { name: "Save update" }).click()));
  await reads("Progress of Subscribers", "25");
  await reads("Progress of Monthly sales", "25");
  await ravi.close();
  await asha.getByRole("button", { name: "Update Sign the lease" }).click();
  await asha.getByRole("dialog").getByRole("button", { name: "Save update" }).click();
  await reads("Progress of Sign the lease", "100");

  await asha.getByRole("link", { name: "Tasks", exact: true }).last().click();
  await asha.getByRole("button", { name: "Write brief", exact: true }).click();
  await asha.getByRole("button", { name: "Mark done" }).click();
  await asha.keyboard.press("Escape");
  await asha.goto(`${BASE}/w/${wid}/goals`);
  await asha.getByRole("link", { name: /Grow the studio/ }).waitFor();
  await asha.getByRole("button", { name: "New goal" }).click();
  await asha.getByRole("textbox", { name: "Goal", exact: true }).fill("Plan the summer party, with a name long enough to need cutting off on a phone");
  await asha.getByRole("button", { name: "Create goal" }).click();
  await asha.getByText("Add a target to say how").waitFor();
  // Started last month and nothing done yet, so it is behind.
  const last = new Date(); last.setDate(1); last.setMonth(last.getMonth() - 1);
  await asha.getByRole("button", { name: /^Start date/ }).click();
  await asha.getByRole("button", { name: "Previous month" }).click();
  await asha.getByRole("button", { name: `1 ${last.toLocaleString("en", { month: "long" })} ${last.getFullYear()}`, exact: true }).click();
  await asha.getByRole("button", { name: /^Due date/ }).click();
  await asha.getByRole("button", { name: "In a week" }).click();
  await asha.getByText("Behind", { exact: true }).waitFor();
  await asha.getByRole("link", { name: "Goals" }).last().click();
  await asha.getByRole("link", { name: /Grow the studio/ }).waitFor();
  await trio(asha, "goals-list");
  await asha.getByRole("link", { name: /Grow the studio/ }).click();
  await reads("Progress of Launch tasks", "50");
  // (25 + 60 + 100 + 25 + 100 + 50) / 6
  await reads("Goal progress", "60");
  await asha.getByText("On track", { exact: true }).waitFor();
  await asha.getByText("How progress and state are worked out").click();
  await trio(asha, "goal");
  if (shot) { await asha.setViewportSize({ width: 390, height: 2000 }); await snap(asha, "goal-phone-long"); await asha.setViewportSize({ width: 1360, height: 850 }); }
  await asha.getByRole("button", { name: "Add target" }).first().click(); await asha.waitForTimeout(300); await snap(asha, "target-dialog"); await asha.keyboard.press("Escape");

  await asha.getByRole("button", { name: "Goal options" }).click();
  await asha.getByRole("menuitem", { name: "Archive goal" }).click();
  await asha.getByText("This goal is archived.").waitFor();
  await asha.getByRole("button", { name: "Restore", exact: true }).click();
  await asha.getByText("This goal is archived.").waitFor({ state: "detached" });
  await asha.getByRole("button", { name: "Goal options" }).click();
  await asha.getByRole("menuitem", { name: "Delete goal" }).click();
  await asha.getByRole("dialog").getByRole("button", { name: "Delete goal" }).click();
  await asha.getByRole("link", { name: /Plan the summer party/ }).waitFor();
  assert.equal(await asha.getByRole("link", { name: /Grow the studio/ }).count(), 0);
}

try {
  await { forms, goals }[part]();
  console.log(`OK ${part}`);
} catch (e) {
  console.log("FAIL", e.message.slice(0, 1500), e.stack?.match(/forms-goals\.mjs:\d+/g)?.[0]);
  if (shot) for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `${shot}/fail-${i}.png` }).catch(() => {});
  process.exitCode = 1;
}
// The browser logs every 404 itself; closed forms are meant to answer with one.
// When two people save one goal at once, the database turns the second away and the app tries again.
const real = [...new Set(problems)].filter((p) => !/status of 404/.test(p) && !(part === "goals" && /status of 400.*documents:commit/.test(p)));
console.log(real.length ? `PROBLEMS\n${real.join("\n")}` : "no console errors");
await browser.close();
