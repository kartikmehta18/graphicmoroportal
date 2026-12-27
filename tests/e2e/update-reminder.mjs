// The team's reminder to post a daily update: setting it, who may, and what people get. Against the local emulators.
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const shot = process.argv[2];
const { browser, person, problems } = await launch();
const id = stamp();
const mail = (n) => `${n}.${id}@example.com`;
const step = (s) => console.log(`- ${s}`);
const check = (ok, what) => { if (!ok) throw new Error(`Check failed: ${what}`); };
const snap = (page, name) => (shot ? page.screenshot({ path: `${shot}/${name}.png` }) : null);
const FS = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const owner = { Authorization: "Bearer owner", "Content-Type": "application/json" };
const outbox = async (to) => {
  const res = await fetch(`${FS}:runQuery`, { method: "POST", headers: owner, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "devOutbox" }], where: { fieldFilter: { field: { fieldPath: "to" }, op: "EQUAL", value: { stringValue: to } } } } }) });
  return (await res.json()).filter((r) => r.document).map((r) => r.document.fields).filter((f) => f.key?.stringValue.startsWith("reminder"));
};
const token = async (email) => (await (await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=x", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ postBody: `id_token=${encodeURIComponent(JSON.stringify({ sub: email, email, email_verified: true }))}&providerId=google.com`, requestUri: "http://localhost", returnSecureToken: true }),
})).json()).idToken;
const save = async (body, t) => (await fetch(`${BASE}/api/workspace/reminder`, { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(body) })).status;
const cron = async () => (await fetch(`${BASE}/api/cron`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET ?? "local-cron-secret"}` } })).json();

try {
  const asha = await person("Asha Rao", mail("asha"));
  const wid = await newWorkspace(asha, "Northwind Studio");
  const page = (path) => `${BASE}/w/${wid}/${path}`;
  await asha.goto(page("settings?tab=people"));
  await asha.getByLabel("Email addresses").fill(mail("ben"));
  await asha.getByRole("button", { name: "Send invitations" }).click();
  await asha.getByText(/Invitation emailed to/).waitFor();
  const ben = await person("Ben Ortiz", mail("ben"));
  await ben.signIn(`/join/${wid}`).catch(() => {});
  await ben.goto(`${BASE}/join/${wid}`);
  await ben.getByRole("button", { name: "Join workspace" }).click();
  await ben.waitForURL(/\/today/);

  await asha.goto(page("updates"));
  await asha.getByText("No automatic reminder.").waitFor();
  await asha.getByRole("link", { name: "Set a time" }).click();
  const on = asha.getByRole("switch", { name: "Remind the team to post updates" });
  await on.click();
  const form = asha.locator("form", { has: on });
  const pressed = () => form.getByRole("button", { pressed: true }).allTextContents();
  check((await pressed()).join() === "Mon,Tue,Wed,Thu,Fri", "working days are chosen at first");
  for (const d of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) await form.getByRole("button", { name: d }).click();
  await asha.getByText("Choose at least one day.").waitFor();
  check(await form.getByRole("button", { name: "Save reminder" }).isDisabled(), "a reminder needs a day");
  for (const d of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) await form.getByRole("button", { name: d }).click();
  await form.getByLabel("Time").fill("00:00");
  await asha.getByText("This time is already over today.").waitFor();
  await snap(asha, "reminder-unsaved");
  // Asha has posted, Ben has not. Nothing calls /api/cron here: the open page has to do it.
  await asha.goto(page("updates"));
  await asha.locator("textarea").first().fill("Finished the launch page");
  await asha.getByRole("button", { name: /^Post/ }).first().click();
  await asha.getByText("1 of 2 posted").waitFor();
  await snap(asha, "updates-page");
  await asha.goto(page("settings?tab=notifications"));
  await on.click();
  for (const d of ["Saturday", "Sunday"]) await form.getByRole("button", { name: d }).click();
  await form.getByLabel("Time").fill("00:00");
  await form.getByRole("button", { name: "Save reminder" }).click();
  await asha.getByText(/Today’s reminder went to 1 person\. Next reminder: Tomorrow at 12:00 am\./).waitFor({ timeout: 100_000 });
  await snap(asha, "reminder-admin");
  step("an admin sets the time and days");

  check((await outbox(mail("ben"))).length === 1 && !(await outbox(mail("asha"))).length, "today's reminder went to Ben, who has not posted, and not to Asha");
  await asha.getByRole("button", { name: "Send me a test" }).click();
  await asha.getByText("Test email sent").waitFor();
  await asha.getByText(/Notifications are off in your browsers/).waitFor();
  check((await outbox(mail("asha"))).length === 1, "the test email went to Asha");
  await snap(asha, "reminder-sent");
  step("a time that is over goes out today, without a scheduler, and a test goes to the admin only");
  const [ashaT, benT] = await Promise.all([token(mail("asha")), token(mail("ben"))]);
  const good = { workspaceId: wid, enabled: true, time: "09:00", days: [1] };
  const got = [await save(good), await save(good, benT), await save({ ...good, time: "25:00" }, ashaT), await save({ ...good, days: [] }, ashaT), await save({ ...good, days: [7] }, ashaT), await save({ ...good, extra: 1 }, ashaT)];
  check(got.join() === "401,403,400,400,400,400", `refusals, got ${got}`);
  const at = async (path, t) => (await fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` }, body: JSON.stringify({ workspaceId: wid }) })).status;
  const strangerT = await token(mail("stranger"));
  const tries = [await at("/api/workspace/reminder/test", benT), await at("/api/workspace/reminder/test", strangerT), await at("/api/workspace/due", strangerT), await at("/api/workspace/due", benT)];
  check(tries.join() === "403,403,403,200", `test and due, got ${tries}`);
  const direct = (t) => fetch(`${FS}/workspaces/${wid}?updateMask.fieldPaths=lastUpdateReminder`, { method: "PATCH", headers: { ...owner, Authorization: `Bearer ${t}` }, body: JSON.stringify({ fields: { lastUpdateReminder: { stringValue: "x" } } }) });
  check((await direct(ashaT)).status === 403, "browsers cannot write it themselves");
  await ben.goto(page("settings?tab=notifications"));
  await ben.getByText("12:00 am, every day").waitFor();
  check(!(await ben.getByRole("switch", { name: "Remind the team to post updates" }).count()), "members cannot change it");
  await snap(ben, "reminder-member");
  step("members and strangers can't change it");

  const ran = await cron();
  console.log("  cron:", JSON.stringify(ran));
  await cron();
  const mails = await outbox(mail("ben"));
  check(mails.length === 1 && mails[0].text.stringValue.includes(`/w/${wid}/updates`), "Ben gets one email with a link");
  check((await outbox(mail("asha"))).every((m) => m.key.stringValue.startsWith("reminder-test/")), "Asha has posted, so she only got her test");
  await ben.goto(page("inbox"));
  const item = ben.getByText("Time for your daily update");
  await item.first().waitFor();
  check((await item.count()) === 1, "one inbox item");
  await snap(ben, "inbox");
  await item.click();
  await ben.waitForURL(/\/updates/);
  step("only the person who has not posted is told, once");

  await asha.goto(page("settings?tab=notifications"));
  await asha.getByRole("switch", { name: "Remind the team to post updates" }).click();
  await asha.getByRole("button", { name: "Save reminder" }).click();
  await asha.getByText("Reminder turned off").waitFor();
  await asha.reload();
  await asha.locator('[role=switch][aria-label="Remind the team to post updates"][aria-checked=false]').waitFor();
  step("turned off again");

  const phone = await person("Asha Rao", mail("asha"), { width: 390, height: 844 }, { colorScheme: "dark" });
  await phone.signIn();
  await phone.goto(page("settings?tab=notifications"));
  await phone.getByRole("switch", { name: "Remind the team to post updates" }).click();
  await phone.waitForTimeout(400);
  check(await phone.evaluate(() => [document.documentElement, ...document.querySelectorAll("main .overflow-y-auto")].every((el) => el.scrollWidth <= el.clientWidth)), "fits a phone");
  await snap(phone, "phone-dark");
  step("fits a phone");
  console.log("OK", wid);
} catch (e) { console.log("FAIL", e.message.slice(0, 1500)); process.exitCode = 1; }
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
