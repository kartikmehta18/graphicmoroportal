// Who sees a way to delete tasks, posts and lists. Asha owns the workspace, Ben is a member.
import { BASE, launch, newWorkspace, stamp } from "./helpers.mjs";

const shot = process.argv[2];
const { browser, person, problems } = await launch();
const DB = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const admin = (path, init = {}) => fetch(`${DB}/${path}`, { ...init, headers: { Authorization: "Bearer owner", "Content-Type": "application/json" } }).then((r) => r.json());
const str = (stringValue) => ({ stringValue });
const check = (ok, what) => { if (!ok) throw new Error(`Wrong: ${what}`); console.log(`ok ${what}`); };
const eventually = async (what, test) => {
  for (let i = 0; i < 60; i++) { if (await test()) return console.log(`ok ${what}`); await new Promise((r) => setTimeout(r, 150)); }
  throw new Error(`Never became true: ${what}`);
};
let asha, ben;
try {
  const id = stamp();
  const mail = `ben.${id}@example.com`;
  asha = await person("Asha Rao", `asha.${id}@example.com`);
  ben = await person("Ben Okoro", mail);
  const snap = (name, p = ben) => (shot ? p.screenshot({ path: `${shot}/${name}.png` }) : null);
  const wid = await newWorkspace(asha, "Delete test");
  const uid = (await admin(`workspaces/${wid}`)).fields.ownerId.stringValue;
  await admin(`workspaces/${wid}/invites/${mail}`, { method: "PATCH", body: JSON.stringify({ fields: { email: str(mail), role: str("member"), workspaceId: str(wid), workspaceName: str("Delete test"), invitedBy: str(uid), invitedByName: str("Asha Rao") } }) });
  await ben.signIn(`/join/${wid}`);
  await ben.getByRole("button", { name: "Join workspace" }).click();
  await ben.waitForURL(/\/w\//);
  const docs = async (name) => (await admin(`workspaces/${wid}/${name}?pageSize=100`)).documents ?? [];
  const titles = async (name) => (await docs(name)).map((d) => (d.fields.title ?? d.fields.name).stringValue).sort().join();
  const make = async (p, title) => {
    await p.getByRole("button", { name: "New task" }).first().click();
    await p.getByLabel("Task title").fill(title);
    await p.getByRole("button", { name: "Create task" }).click();
    await eventually(`${title} is saved`, async () => (await titles("tasks")).includes(title));
  };
  await make(asha, "From Asha");
  await make(ben, "From Ben");

  const [list] = await docs("lists");
  const lid = list.name.split("/").pop();
  const taskId = (await docs("tasks")).find((d) => d.fields.title.stringValue === "From Asha").name.split("/").pop();
  await ben.goto(`${BASE}/w/${wid}/l/${lid}?task=${taskId}`);
  await ben.getByRole("button", { name: "Task options" }).click();
  await ben.getByRole("menuitem", { name: "Duplicate" }).waitFor();
  check(await ben.getByRole("menuitem", { name: "Delete task" }).count() === 0, "a member gets no Delete on someone else's task");
  await snap("task-menu");
  await ben.goto(`${BASE}/w/${wid}/l/${lid}`);
  const bar = ben.getByRole("toolbar", { name: "Edit selected tasks" });
  await ben.getByLabel("Select From Asha").check();
  await bar.getByRole("button", { name: "Status" }).waitFor();
  check(await bar.getByRole("button", { name: "Delete" }).count() === 0, "or when only that one is selected");
  await ben.getByLabel("Select From Ben").check();
  await bar.getByRole("button", { name: "Delete" }).click();
  await ben.getByText("One of the selected tasks was made by someone else and will stay. Only yours is removed.").waitFor();
  await snap("bulk");
  await ben.getByRole("button", { name: "Delete 1 task" }).click();
  await eventually("only Ben's own task is deleted", async () => (await titles("tasks")) === "From Asha");

  // Ben's own list, with a task from Asha in it.
  const options = (p, name) => p.getByRole("button", { name: `Options for ${name}`, exact: true });
  await admin(`workspaces/${wid}/lists?documentId=bens`, { method: "POST", body: JSON.stringify({ fields: { name: str("Ben list"), spaceId: list.fields.spaceId, folderId: { nullValue: null }, description: str(""), order: { integerValue: "9" }, createdBy: str((await docs("members")).find((m) => m.fields.name.stringValue === "Ben Okoro").name.split("/").pop()) } }) });
  await admin(`workspaces/${wid}/tasks/${taskId}?updateMask.fieldPaths=listId`, { method: "PATCH", body: JSON.stringify({ fields: { listId: str("bens") } }) });
  await options(ben, "Ben list").click();
  await ben.getByRole("menuitem", { name: "Delete list" }).click();
  const no = ben.getByRole("dialog", { name: "You can’t delete Ben list" });
  await no.getByText("One task in here was made by other people.").waitFor();
  await snap("list");
  await no.getByRole("button", { name: "Close" }).last().click();
  check((await titles("lists")).includes("Ben list"), "a list with other people's tasks stays");

  // Posts.
  const plan = async (p, title) => {
    await p.goto(`${BASE}/w/${wid}/planner`);
    await p.getByRole("button", { name: "New post" }).first().click();
    const d = p.getByRole("dialog", { name: "New post" });
    await d.getByLabel("Title").fill(title);
    await d.getByRole("button", { name: "Save post" }).click();
    await eventually(`${title} is saved`, async () => (await titles("posts")).includes(title));
  };
  await plan(asha, "Asha post");
  await plan(ben, "Ben post");
  const edit = async (p, title) => { await p.getByRole("button", { name: new RegExp(title) }).first().click(); const d = p.getByRole("dialog", { name: "Edit post" }); await d.getByRole("button", { name: "Duplicate" }).waitFor(); return d; };
  let d = await edit(ben, "Asha post");
  check(await d.getByRole("button", { name: "Delete post" }).count() === 0, "a member gets no Delete on someone else's post");
  await snap("post");
  await ben.keyboard.press("Escape");
  d = await edit(ben, "Ben post");
  await d.getByRole("button", { name: "Delete post" }).click();
  await ben.getByRole("dialog", { name: "Delete this post?" }).getByRole("button", { name: "Delete post" }).click();
  await eventually("but can delete their own", async () => (await titles("posts")) === "Asha post");

  // The owner can delete everything.
  await options(asha, "Ben list").click();
  await asha.getByRole("menuitem", { name: "Delete list" }).click();
  await asha.getByRole("dialog", { name: "Delete Ben list?" }).getByRole("button", { name: "Delete list" }).click();
  await eventually("an admin deletes Ben's list and what is in it", async () => !(await titles("lists")).includes("Ben list") && (await titles("tasks")) === "");
  if (problems.length) throw new Error(`Browser errors:\n${problems.join("\n")}`);
  console.log("PASS deleting");
} catch (e) {
  console.error(e);
  if (shot) { await asha?.screenshot({ path: `${shot}/fail-asha.png` }).catch(() => {}); await ben?.screenshot({ path: `${shot}/fail-ben.png` }).catch(() => {}); }
  process.exitCode = 1;
} finally { await browser.close(); }
