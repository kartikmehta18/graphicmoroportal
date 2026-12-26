// Task panel and inbox. Two people work on the same task.
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";

const shot = process.argv[2];
const { browser, person, problems } = await launch();
const DB = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const admin = (path, init = {}) => fetch(`${DB}/${path}`, { ...init, headers: { Authorization: "Bearer owner", "Content-Type": "application/json" } }).then((r) => r.json());
const str = (stringValue) => ({ stringValue });
const passed = [];
const NAV = { waitUntil: "domcontentloaded", timeout: 45_000 }; // the dev server compiles on demand
const step = async (name, work) => { await work(); passed.push(name); };
const eventually = async (what, test) => {
  for (let i = 0; i < 40; i++) { if (await test()) return; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error(`Never became true: ${what}`);
};
const snap = (page, name) => (shot ? page.screenshot({ path: `${shot}/${name}.png` }) : null);
let asha;
let ben;
try {
  const id = stamp();
  asha = await person("Asha Rao", `asha.${id}@example.com`);
  const benMail = `ben.${id}@example.com`;
  ben = await person("Ben Okoro", benMail, { width: 390, height: 844 });
  const wid = await newWorkspace(asha, "Panel test");
  const uid = (await admin(`workspaces/${wid}`)).fields.ownerId.stringValue;
  await admin(`workspaces/${wid}/invites/${benMail}`, { method: "PATCH", body: JSON.stringify({ fields: { email: str(benMail), role: str("member"), workspaceId: str(wid), workspaceName: str("Panel test"), invitedBy: str(uid), invitedByName: str("Asha Rao") } }) });
  await ben.signIn(`/join/${wid}`);
  await ben.getByRole("button", { name: /join|accept/i }).first().click();
  await ben.waitForURL(/\/w\//);

  const make = async (title) => {
    await asha.getByRole("button", { name: "New task" }).first().click();
    await asha.getByLabel("Task title").fill(title);
    await asha.getByRole("button", { name: "Create task" }).click();
    await asha.getByText("Task created").first().waitFor();
    await asha.getByRole("button", { name: "Dismiss" }).first().click();
  };
  const task = async (title) => {
    const { documents = [] } = await admin(`workspaces/${wid}/tasks?pageSize=100`);
    const d = documents.find((x) => x.fields.title.stringValue === title);
    return d && { id: d.name.split("/").pop(), ...d.fields };
  };
  await make("Write launch brief");
  await make("Collect quotes");
  const main = await task("Write launch brief");
  const url = `${BASE}/w/${wid}/l/${main.listId.stringValue}?task=${main.id}`;
  const panel = asha.getByRole("dialog", { name: /^Task: / });
  const part = (name) => panel.getByRole("region", { name, exact: true });

  await step("Escape closes and focus returns", async () => {
    await asha.keyboard.press("Control+k");
    await asha.getByLabel("Search the workspace").fill("launch brief");
    await asha.getByRole("option", { name: /Write launch brief/ }).click();
    await panel.waitFor();
    await eventually("focus is in the panel", () => asha.evaluate(() => !!document.activeElement.closest('[role="dialog"]')));
    await asha.keyboard.press("Escape");
    await panel.waitFor({ state: "detached" });
    await eventually("task is out of the address", async () => !asha.url().includes("task="));
  });

  await asha.goto(url, NAV);
  await panel.waitFor();

  await step("fields save", async () => {
    await panel.getByRole("button", { name: /^Priority/ }).click();
    await asha.getByRole("menuitem", { name: "High" }).click();
    await panel.getByRole("button", { name: /^Assignees/ }).click();
    await asha.getByRole("menuitem", { name: "Ben Okoro" }).click();
    await asha.keyboard.press("Escape");
    if (!(await panel.isVisible())) throw new Error("Escape in a popover closed the panel");
    await panel.getByRole("button", { name: /^Start date/ }).click();
    await asha.getByRole("button", { name: "In a week" }).click();
    await panel.getByRole("button", { name: /^Due date/ }).first().click();
    await asha.getByRole("button", { name: "Tomorrow", exact: true }).click();
    await panel.getByText("The start date is after the due date.").waitFor();
    await panel.getByLabel("Estimate").fill("soon");
    await panel.getByLabel("Estimate").blur();
    await panel.getByText("Write a time such as 45m").waitFor();
    await panel.getByLabel("Estimate").fill("1.5h");
    await panel.getByLabel("Estimate").press("Enter");
    await eventually("estimate is 90", async () => (await task("Write launch brief")).estimateMinutes.integerValue === "90");
    await panel.getByRole("button", { name: "Add a tag" }).click();
    await asha.getByLabel("Tag name").fill("#launch");
    await asha.getByLabel("Tag name").press("Enter");
    await panel.getByRole("button", { name: "Remove tag launch" }).waitFor();
    await asha.keyboard.press("Escape");
  });

  await step("description, preview and checkbox", async () => {
    await panel.getByRole("button", { name: "Add a description" }).click();
    await panel.getByRole("textbox", { name: "Description" }).fill("## Goal\nOne page the **whole team** can read.\n\n- [ ] Pick a date\n- [ ] Name an owner");
    await panel.getByRole("button", { name: "Preview" }).click();
    await part("Description").getByRole("checkbox", { name: "Pick a date" }).click();
    await eventually("checkbox is stored", async () => (await task("Write launch brief")).description.stringValue.includes("- [x] Pick a date"));
  });

  await step("subtasks", async () => {
    await part("Subtasks").getByRole("button", { name: "Add subtask" }).click();
    for (const t of ["Outline", "First draft"]) { await panel.getByLabel("Subtask title").fill(t); await panel.getByLabel("Subtask title").press("Enter"); }
    await part("Subtasks").getByRole("checkbox", { name: "Outline is done" }).click();
    await panel.getByText("1 of 2 done").waitFor();
    await panel.getByRole("button", { name: "First draft", exact: true }).click();
    await asha.getByRole("dialog", { name: "Task: First draft" }).waitFor();
    if (await part("Subtasks").count()) throw new Error("A subtask offers subtasks");
    await panel.getByRole("button", { name: "Parent task: Write launch brief" }).click();
    await asha.getByRole("dialog", { name: "Task: Write launch brief" }).waitFor();
  });

  await step("checklist", async () => {
    const list = part("Checklist");
    await list.getByRole("button", { name: "Add item" }).click();
    for (const t of ["One", "Two", "Three"]) { await panel.getByLabel("Checklist item", { exact: true }).fill(t); await panel.getByLabel("Checklist item", { exact: true }).press("Enter"); await list.getByLabel(`${t} is done`).waitFor(); }
    await panel.getByLabel("Checklist item", { exact: true }).press("Escape");
    await list.getByRole("button", { name: "Move Three up" }).click();
    await eventually("moved item keeps focus", () => asha.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Move Three up"));
    await list.getByLabel("One is done").check();
    await list.getByLabel("Checklist item text").nth(2).fill("Two, edited");
    await list.getByLabel("Checklist item text").nth(2).press("Enter");
    await list.getByRole("button", { name: "Remove One" }).click();
    await eventually("order is Three, Two", async () => (await task("Write launch brief")).checklist.arrayValue.values?.map((v) => v.mapValue.fields.text.stringValue).join() === "Three,Two, edited");
  });

  await step("links are checked", async () => {
    await part("Links").getByRole("button", { name: "Add link" }).click();
    await asha.getByLabel("Web address").fill("javascript:alert(1)");
    await asha.getByRole("button", { name: "Save link" }).click();
    await asha.getByText("Enter a full web address").waitFor();
    await asha.getByLabel("Web address").fill("example.com/brief");
    await asha.getByLabel("Name (optional)").fill("Brief template");
    await asha.getByRole("button", { name: "Save link" }).click();
    const href = await part("Links").getByRole("link", { name: "Brief template" }).getAttribute("href");
    if (href !== "https://example.com/brief") throw new Error(`Link is ${href}`);
  });

  await step("dependencies, loops and the finish warning", async () => {
    const add = () => part("Waiting for").getByRole("button", { name: "Add task" }).click();
    await add();
    if (await asha.getByRole("menuitem", { name: /Write launch brief/ }).count()) throw new Error("A task can wait for itself");
    await asha.getByRole("menuitem", { name: /Collect quotes/ }).click();
    await panel.getByText("1 still open").waitFor();
    await panel.getByRole("button", { name: "Mark done" }).click();
    await asha.getByRole("dialog", { name: "Finish this before its blockers?" }).waitFor();
    await snap(asha, "blocked");
    await asha.keyboard.press("Escape");
    if ((await task("Write launch brief")).completedAt.nullValue === undefined) throw new Error("It was finished anyway");
    await part("Waiting for").getByRole("button", { name: "Collect quotes", exact: true }).click();
    await asha.getByRole("dialog", { name: "Task: Collect quotes" }).waitFor();
    await panel.getByText("Holding up").waitFor();
    await add();
    if (!(await asha.getByRole("menuitem", { name: /Write launch brief/ }).isDisabled())) throw new Error("A loop is allowed");
    await asha.keyboard.press("Escape");
    await asha.goto(url, NAV);
  });

  await step("time", async () => {
    const time = part("Time tracked");
    await time.getByRole("button", { name: "Start timer" }).click();
    await time.getByRole("timer").waitFor();
    await time.getByRole("button", { name: /Stop/ }).click();
    await time.getByRole("button", { name: "Log time" }).click();
    await asha.getByLabel("Time spent").fill("1h 45m");
    await asha.getByLabel("Note (optional)").fill("Interviews");
    await asha.getByRole("button", { name: "Log time" }).last().click();
    await time.getByText("1h 46m of 1h 30m estimated").waitFor();
    await time.getByText("16m over the estimate").waitFor();
  });

  await step("comments with a mention, edit and delete", async () => {
    const box = panel.getByLabel("Comment", { exact: true });
    await box.pressSequentially("Ready for you @Be");
    await asha.getByRole("option", { name: "Ben Okoro" }).click();
    await box.press("Enter");
    await part("Activity").getByText("@Ben Okoro").waitFor();
    await box.fill("Second one");
    await box.press("Enter");
    await part("Activity").getByText("Second one").waitFor();
    await part("Activity").getByRole("button", { name: "Options for your comment" }).last().click();
    await asha.getByRole("menuitem", { name: "Edit" }).click();
    await panel.getByLabel("Edit comment").fill("Second one, clearer");
    await panel.getByRole("button", { name: "Save", exact: true }).click();
    await part("Activity").getByText(/, edited/).waitFor();
    await panel.getByLabel("Edit comment").waitFor({ state: "detached" }); // "edited" shows before the save finishes
    await part("Activity").getByRole("button", { name: "Options for your comment" }).last().click();
    await asha.getByRole("menuitem", { name: "Delete" }).click();
    await asha.getByRole("button", { name: "Delete comment" }).click();
    await part("Activity").getByText("Second one, clearer").waitFor({ state: "detached" });
    await box.fill("Half a thought");
    await box.press("Escape");
    await asha.keyboard.press("Escape");
    await panel.waitFor({ state: "detached" });
    await asha.goBack();
    await panel.waitFor();
    if ((await panel.getByLabel("Comment", { exact: true }).inputValue()) !== "Half a thought") throw new Error("The unsent comment was lost");
    await panel.getByLabel("Comment", { exact: true }).fill("");
  });
  const scroll = (y) => panel.locator(".overflow-y-auto").first().evaluate((el, top) => el.scrollTo(0, top), y);
  const theme = (t) => asha.evaluate((v) => { document.documentElement.dataset.theme = v; }, t);
  await part("Activity").getByText("@Ben Okoro").waitFor();
  await scroll(9999);
  await snap(asha, "panel-bottom");
  await theme("dark");
  await snap(asha, "panel-bottom-dark");
  await scroll(0);
  await snap(asha, "panel-top-dark");
  await theme("light");

  await step("inbox opens the task", async () => {
    await ben.goto(`${BASE}/w/${wid}/inbox`, NAV);
    await ben.getByText("Asha Rao mentioned you in Write launch brief").waitFor();
    await ben.getByText("Assigned to you: Write launch brief").waitFor();
    await snap(ben, "inbox-390");
    await ben.getByRole("link", { name: /mentioned you/ }).click();
    await ben.getByRole("dialog", { name: "Task: Write launch brief" }).waitFor();
    await snap(ben, "panel-390");
  });

  await step("a teammate's edit is not overwritten", async () => {
    const mine = panel.getByLabel("Task title");
    const theirs = ben.getByRole("dialog").getByLabel("Task title");
    await mine.fill("Asha's title");
    await theirs.fill("Ben's title");
    await theirs.press("Enter");
    await panel.getByText("Someone else changed the title").waitFor();
    await mine.blur();
    if (!(await task("Ben's title"))) throw new Error("Ben's title was overwritten");
    await snap(asha, "conflict");
    await panel.getByRole("button", { name: "Use theirs" }).click();
    if ((await mine.inputValue()) !== "Ben's title") throw new Error("Their title is not shown");
    await theirs.fill("Write launch brief");
    await theirs.press("Enter");
    await eventually("Asha sees the change", async () => (await mine.inputValue()) === "Write launch brief");
  });

  await step("clicking outside saves and closes", async () => {
    await panel.getByLabel("Task title").fill("Launch brief");
    await asha.mouse.click(300, 400);
    await panel.waitFor({ state: "detached" });
    await eventually("title is stored", async () => !!(await task("Launch brief")));
    await asha.goBack();
    await panel.waitFor();
  });

  await step("duplicate, move and delete", async () => {
    const space = await admin(`workspaces/${wid}/spaces?documentId=sp2`, { method: "POST", body: JSON.stringify({ fields: { name: str("Studio"), color: str("#2F6DB5"), order: { integerValue: "5" }, createdBy: str(uid), statuses: { arrayValue: { values: [{ mapValue: { fields: { id: str("new"), name: str("New"), color: str("#7A8781"), kind: str("open") } } }] } } } }) });
    if (space.error) throw new Error(space.error.message);
    await admin(`workspaces/${wid}/lists?documentId=li2`, { method: "POST", body: JSON.stringify({ fields: { name: str("Requests"), spaceId: str("sp2"), folderId: { nullValue: null }, description: str(""), order: { integerValue: "5" }, createdBy: str(uid) } }) });
    const menu = (name) => panel.getByRole("button", { name: "Task options" }).click().then(() => asha.getByRole("menuitem", { name }).click());
    await menu("Duplicate");
    await asha.getByText("Task duplicated").waitFor();
    await eventually("two copies of the subtask", async () => (await admin(`workspaces/${wid}/tasks?pageSize=100`)).documents.filter((d) => d.fields.title.stringValue === "Outline").length === 2);
    await menu("Move to another list");
    await asha.getByRole("combobox", { name: "List" }).selectOption({ label: "Requests" });
    await asha.getByText("go back to “New”").waitFor();
    await asha.getByRole("button", { name: "Move task" }).click();
    await asha.getByText("Moved to Requests").waitFor();
    const moved = await task("Launch brief");
    if (moved.statusId.stringValue !== "new" || moved.spaceId.stringValue !== "sp2") throw new Error("Status or space is wrong after moving");
    await menu("Delete task");
    await asha.getByRole("button", { name: "Delete task" }).click();
    await asha.getByText("Task deleted").waitFor();
    if (await task("Launch brief")) throw new Error("The task still exists");
    await ben.getByText("This task is gone").waitFor();
    await snap(ben, "gone-390");
  });

  await step("inbox read, filter and delete", async () => {
    await ben.goto(`${BASE}/w/${wid}/inbox`, NAV);
    await ben.getByRole("button", { name: "All", exact: true }).click();
    const rows = ben.locator("[data-inbox-row]");
    await rows.first().waitFor();
    const before = await rows.count();
    await ben.getByLabel("Kind of notification").selectOption("mention");
    await eventually("only mentions", async () => (await rows.count()) === 1);
    await ben.getByRole("button", { name: "Mark as unread" }).click();
    await ben.getByRole("button", { name: "Mark as read" }).waitFor();
    await ben.getByRole("button", { name: "Delete notification" }).click();
    await ben.getByText("No mentions here").waitFor();
    await ben.getByRole("button", { name: "Show every kind" }).click();
    await eventually("one fewer row", async () => (await rows.count()) === before - 1);
    await ben.getByRole("button", { name: "Mark all read" }).click();
    await ben.getByRole("button", { name: "Unread", exact: true }).click();
    await ben.getByText("You have read everything").waitFor();
    await asha.goto(`${BASE}/w/${wid}/inbox`, NAV);
    await asha.getByText("Nothing in your inbox").waitFor();
  });
  console.log("OK", wid);
} catch (e) {
  console.log("FAIL", e.message.slice(0, 1500), e.stack?.split("\n").filter((l) => l.includes("task-panel.mjs")).join("\n"));
  await snap(asha, "fail-asha"); if (ben) await snap(ben, "fail-ben");
  process.exitCode = 1;
}
console.log(`passed: ${passed.join("; ")}`);
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
