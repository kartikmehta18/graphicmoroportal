// A working day for a small team, in three parts that run side by side, each in its own workspace.
// Usage: node tests/e2e/team-day.mjs [screenshot folder] [work|talk|wrap]
import { mkdirSync } from "node:fs";
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const [shot, only] = process.argv.slice(2);
if (shot) mkdirSync(shot, { recursive: true });
const DB = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" }; // emulator-only: skips the rules
const admin = async (path, init) => {
  const r = await fetch(`${DB}/${path}`, { headers: OWNER, ...init });
  if (!r.ok) throw new Error(`${path}: ${await r.text()}`);
  return r.json();
};
const docs = async (path) => ((await admin(`${path}?pageSize=300`)).documents ?? []).map((d) => ({ id: d.name.split("/").pop(), ...d.fields }));
const text = (page) => page.getByRole("textbox", { name: "Page text" });
const id = stamp();
const { browser, person, problems } = await launch();
const t0 = Date.now();

function part(name) {
  const say = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s ${name}: ${s}`);
  const people = [];
  return {
    say, people,
    check: (ok, what) => { if (!ok) throw new Error(`Expected: ${what}`); say(what); },
    until: async (what, test) => {
      for (let i = 0; i < 60; i++) { if (await test()) return say(what); await new Promise((r) => setTimeout(r, 200)); }
      throw new Error(`Never became true: ${what}`);
    },
    pic: (page, file) => (shot ? page.screenshot({ path: `${shot}/${name}-${file}.png` }) : null),
    mail: (who) => `${who}.${name}.${id}@example.com`,
    async join(who, first, wid) {
      const p = await person(who, this.mail(first));
      people.push(p);
      await p.goto(`${BASE}/join/${wid}`);
      await p.getByLabel("Test name").fill(who);
      await p.getByLabel("Test email").fill(this.mail(first));
      await p.getByRole("button", { name: "Sign in as test user" }).click();
      await p.getByRole("button", { name: "Join workspace" }).click();
      await p.waitForURL(/\/today/);
      return p;
    },
    async open(...names) {
      const asha = await person("Asha Rao", this.mail("asha"));
      people.push(asha);
      const wid = await newWorkspace(asha, "Northwind Studio");
      await asha.getByRole("button", { name: "Workspace menu" }).or(asha.getByRole("button", { name: /Northwind Studio/ })).first().click();
      await asha.getByRole("menuitem", { name: "Invite people" }).click();
      await asha.getByLabel("Email addresses").fill(names.map((n) => this.mail(n)).join(", "));
      await asha.getByRole("button", { name: "Send invitations" }).click();
      await asha.getByText(/Invitation emailed to/).waitFor();
      say("workspace created, invitations sent from Settings");
      return { asha, wid };
    },
  };
}
const send = async (page, box, words) => { await page.getByRole("textbox", { name: box }).fill(words); await page.keyboard.press("Enter"); };
const row = (page, words) => page.getByRole("article").filter({ hasText: words });
const link = (page, name) => page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name });

/** Invite, assign, inbox badge, board, comment with a mention. */
async function work() {
  const t = part("work");
  const { asha, wid } = await t.open("ben");
  const ben = await t.join("Ben Okafor", "ben", wid);
  await asha.getByText("2 people in this workspace").waitFor();
  t.say("the teammate shows up in Settings live");

  await asha.getByRole("button", { name: "New task" }).first().click();
  const dlg = asha.getByRole("dialog", { name: "New task" });
  await dlg.getByLabel("Task title").fill("Write launch brief");
  await dlg.getByRole("button", { name: /^Due date/ }).click();
  await asha.getByRole("button", { name: "Today", exact: true }).click();
  await dlg.getByRole("button", { name: /^Assignees/ }).click();
  await asha.getByRole("menuitem", { name: "Ben Okafor" }).click();
  await asha.keyboard.press("Escape");
  await dlg.getByRole("button", { name: "Create task" }).click();
  await asha.getByText("Task created").waitFor();

  await link(ben, /^Inbox.*1 unread|^Inbox 1/).or(ben.getByLabel("1 unread")).first().waitFor();
  t.say("the inbox badge appears without a reload");
  await ben.getByRole("region", { name: "Today", exact: true }).getByText("Write launch brief").waitFor();
  t.say("the task is on the teammate's Today page");
  await link(ben, /^Inbox/).click();
  await ben.getByRole("link", { name: /Assigned to you: Write launch brief/ }).click();
  await ben.getByRole("dialog", { name: "Task: Write launch brief" }).waitFor();
  await t.pic(ben, "assigned");
  await ben.keyboard.press("Escape");
  await ben.getByLabel("1 unread").waitFor({ state: "detached" });
  t.say("reading the item clears the badge");

  await ben.getByRole("button", { name: "Board", exact: true }).click();
  await ben.getByRole("button", { name: /^Group:/ }).waitFor({ state: "detached" }); // the list has a "To do" region too
  const lane = (p, n) => p.getByRole("region", { name: n, exact: true });
  const card = lane(ben, "To do").getByRole("button", { name: "Write launch brief", exact: true });
  await card.waitFor();
  const [a, b] = [await card.boundingBox(), await lane(ben, "In progress").boundingBox()];
  await ben.mouse.move(a.x + 20, a.y + 8); await ben.mouse.down();
  await ben.mouse.move(a.x + 34, a.y + 18, { steps: 3 });
  await ben.mouse.move(b.x + b.width / 2, b.y + 70, { steps: 12 }); await ben.waitForTimeout(250);
  await ben.mouse.up();
  await lane(ben, "In progress").getByRole("button", { name: "Write launch brief", exact: true }).waitFor();
  await t.until("dragging the card saves the status", async () => (await docs(`workspaces/${wid}/tasks`))[0].statusId.stringValue === "doing");
  await link(asha, /^Tasks/).click();
  await lane(asha, "In progress").getByRole("button", { name: "Write launch brief", exact: true }).waitFor();
  t.say("the admin sees the new status live");

  await lane(ben, "In progress").getByRole("button", { name: "Write launch brief", exact: true }).click();
  const box = ben.getByRole("dialog", { name: /^Task: / }).getByLabel("Comment", { exact: true });
  await box.pressSequentially("First draft is ready @Ash");
  await ben.getByRole("option", { name: "Asha Rao" }).click();
  await box.press("Enter");
  await ben.getByRole("region", { name: "Activity" }).getByText("@Asha Rao").waitFor();
  await asha.getByLabel("1 unread").waitFor();
  await link(asha, /^Inbox/).click();
  await asha.getByText("Ben Okafor mentioned you in Write launch brief").waitFor();
  t.check((await asha.locator("[data-inbox-row]").count()) === 1, "a mention arrives once, not again as a comment");
  await t.pic(asha, "mention");

  await ben.getByRole("button", { name: "Mark done" }).click();
  await ben.getByRole("button", { name: "Reopen" }).waitFor();
  await t.until("finishing sets the completion time", async () => "integerValue" in (await docs(`workspaces/${wid}/tasks`))[0].completedAt);
  await t.pic(ben, "done");
}

/** Channel, thread, DM, a private channel, and a scheduled post. */
async function talk() {
  const t = part("talk");
  const { asha, wid } = await t.open("ben", "mira");
  const [ben, mira] = await Promise.all([t.join("Ben Okafor", "ben", wid), t.join("Mira Sen", "mira", wid)]);
  for (const p of [asha, ben, mira]) { await link(p, /^Chat/).click(); await p.waitForURL(/\/chat\/\w+$/); }
  for (const p of [ben, mira]) {
    // New people may have to join #general first.
    await p.getByRole("textbox", { name: "Message #general" }).or(p.getByRole("button", { name: "Join channel" })).first().waitFor();
    if (await p.getByRole("button", { name: "Join channel" }).count()) await p.getByRole("button", { name: "Join channel" }).click();
    await p.getByRole("textbox", { name: "Message #general" }).waitFor();
  }
  await send(asha, "Message #general", "Morning! Launch is on **Friday**.");
  await Promise.all([ben, mira].map((p) => row(p, "Launch is on").waitFor()));
  t.say("a channel message reaches everyone");
  await row(ben, "Launch is on").hover();
  await row(ben, "Launch is on").getByRole("button", { name: "Reply in thread" }).click();
  await send(ben, "Reply in thread", "I will bring the posters");
  await row(asha, "Launch is on").getByRole("button", { name: /1 reply/ }).click();
  await asha.getByRole("region", { name: "Thread" }).getByText("I will bring the posters").waitFor();
  await asha.getByLabel("1 unread").waitFor();
  t.say("thread reply shows live and lands in the inbox");
  await asha.getByRole("button", { name: "Close thread" }).click();

  await asha.getByRole("button", { name: "New message" }).click();
  await asha.getByRole("button", { name: /Ben Okafor/ }).click();
  await asha.waitForURL(/\/chat\/dm_/);
  await send(asha, "Message Ben Okafor", "Can you check the budget?");
  await ben.getByRole("link", { name: /Asha Rao.*new messages/ }).click();
  await row(ben, "check the budget").waitFor();
  await send(ben, "Message Asha Rao", "Looks fine to me");
  await row(asha, "Looks fine to me").waitFor();
  t.check((await mira.getByRole("link", { name: /Asha Rao|Ben Okafor/ }).count()) === 0, "a direct message works and the third person does not see it");

  await asha.getByRole("button", { name: "New channel" }).click();
  const form = asha.getByRole("dialog", { name: "New channel" });
  await form.getByLabel("Name").fill("budget");
  await form.getByRole("switch", { name: "Private channel" }).click();
  await form.getByRole("checkbox", { name: /Ben Okafor/ }).check();
  await form.getByRole("button", { name: "Create channel" }).click();
  await asha.getByRole("textbox", { name: "Message #budget" }).waitFor();
  await send(asha, "Message #budget", "Numbers for the board only");
  const secret = asha.url().split("/").pop();
  await ben.getByRole("link", { name: /budget.*new messages/ }).click();
  await row(ben, "Numbers for the board").waitFor();
  t.check((await mira.getByRole("link", { name: /budget/ }).count()) === 0, "the private channel is not listed for the third person");
  await mira.getByRole("button", { name: /Browse channels/ }).click();
  t.check((await mira.getByRole("dialog").getByText("budget").count()) === 0, "nor under Browse channels");
  await mira.keyboard.press("Escape");
  const before = mira.url();
  await mira.goto(`${BASE}/w/${wid}/chat/${secret}`);
  await mira.getByText("You can’t open this conversation").waitFor();
  t.check((await mira.getByText("Numbers for the board").count()) === 0, "nor through its address");
  await mira.goto(before);

  // A post for the team channel: planned in the app, moved into the past here, sent by the job.
  await link(ben, /^Post planner/).click();
  await ben.getByRole("button", { name: "New post" }).first().click();
  const post = ben.getByRole("dialog", { name: "New post" });
  await post.getByRole("button", { name: "Scheduled" }).click();
  await post.getByLabel("Title").fill("Doors open Friday");
  await post.getByLabel("Text").fill("Bring a friend.");
  await post.getByLabel("Team channel").check();
  await post.getByLabel("Channel", { exact: true }).selectOption({ label: "#general" });
  const d = new Date(Date.now() + 86_400_000);
  await post.getByLabel("Date").fill(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  await post.getByLabel("Time").fill("10:00");
  await t.pic(ben, "post");
  await post.getByRole("button", { name: "Schedule post" }).click();
  await post.waitFor({ state: "detached" });
  const [saved] = await docs(`workspaces/${wid}/posts`);
  const cron = async (secretWord) => { const r = await fetch(`${BASE}/api/cron`, { headers: { Authorization: `Bearer ${secretWord}` } }); return { status: r.status, body: await r.json() }; };
  const sent = async () => (await docs(`workspaces/${wid}/channels/${mira.url().split("/").pop()}/messages`)).filter((m) => m.postId?.stringValue === saved.id).length;
  t.check((await cron("local-cron-secret")).status === 200 && (await sent()) === 0, "the job leaves a post alone before its time");
  await admin(`workspaces/${wid}/posts/${saved.id}?updateMask.fieldPaths=scheduledAt`, { method: "PATCH", body: JSON.stringify({ fields: { scheduledAt: { integerValue: String(Date.now() - 60_000) } } }) });
  t.check((await cron("nope")).status === 401, "the job needs its secret");
  const runs = await Promise.all([cron("local-cron-secret"), cron("local-cron-secret")]);
  t.check(runs.every((r) => r.status === 200), `two jobs at once finish (${JSON.stringify(runs.map((r) => r.body.published ?? r.body))})`);
  await row(mira, "Doors open Friday").getByText("From the post planner").waitFor();
  t.check((await sent()) === 1, "the scheduled post is in the channel exactly once, live");
  await t.pic(mira, "published");
  await ben.goto(`${BASE}/w/${wid}/planner?view=list`);
  await ben.getByRole("button", { name: /Doors open Friday.*[Pp]ublished|[Pp]ublished.*Doors open Friday/ }).first().waitFor();
  t.say("the planner shows it as published");
}

/** Updates, docs, time, matching reports, search, and losing access. */
async function wrap() {
  const t = part("wrap");
  const { asha, wid } = await t.open("ben");
  const ben = await t.join("Ben Okafor", "ben", wid);
  const W = `${BASE}/w/${wid}`;
  await link(asha, /^Tasks/).click();
  await asha.getByRole("button", { name: "Add task" }).first().click();
  for (const title of ["Print posters", "Book the venue", "Order badges"]) {
    await asha.getByRole("textbox", { name: "Add task" }).fill(title); await asha.keyboard.press("Enter");
    await asha.getByRole("button", { name: title, exact: true }).waitFor();
  }
  await asha.keyboard.press("Escape");
  await asha.getByRole("button", { name: "Print posters", exact: true }).click();
  await asha.getByRole("button", { name: "Mark done" }).click();
  await asha.getByRole("button", { name: "Reopen" }).waitFor();
  await asha.keyboard.press("Escape");

  // Both post an update, one of them blocked.
  const write = async (p, done, blocker) => {
    await link(p, /^Daily updates/).click();
    const form = p.getByRole("region", { name: "My update" });
    await form.getByLabel("Done").fill(done);
    if (blocker) await form.getByLabel("Blockers").fill(blocker);
    await form.getByRole("button", { name: "Post update" }).click();
  };
  await Promise.all([write(asha, "- Printed the posters"), write(ben, "- Called three venues", "Waiting for the deposit")]);
  await asha.getByRole("article", { name: "Update from Ben Okafor" }).getByText("Waiting for the deposit").waitFor();
  await ben.getByRole("article", { name: "Update from Asha Rao" }).getByText("Printed the posters").waitFor();
  await asha.getByText("Everyone has posted").waitFor();
  t.say("both updates are visible to each other");
  await asha.getByRole("button", { name: "Blockers" }).click();
  await asha.getByText("Waiting for the deposit").filter({ visible: true }).first().waitFor();
  t.say("the blocker is listed");
  await t.pic(asha, "blockers");

  await link(asha, /^Docs/).click();
  await asha.getByRole("button", { name: "Write the first page" }).click();
  await asha.waitForURL(/\/docs\/[\w-]+/);
  await asha.getByRole("textbox", { name: "Page title" }).fill("Venue checklist");
  await text(asha).fill("Ask about parking.");
  await asha.getByTestId("save-state").filter({ hasText: /^Saved$/, visible: true }).waitFor();
  await ben.goto(asha.url());
  await ben.getByText("Ask about parking.").first().waitFor();
  await ben.getByRole("button", { name: "Write", exact: true }).click();
  await text(ben).fill("Ask about parking.\nAsk about power.");
  await asha.waitForFunction(() => [...document.querySelectorAll("textarea")].some((x) => x.value.includes("Ask about power.")));
  t.say("a doc edited by one is updated live for the other");

  const log = async (p, time) => {
    await link(p, /^Time/).click();
    await p.getByRole("button", { name: "Log time" }).first().click();
    const box = p.getByRole("dialog");
    await box.getByLabel("Time spent").fill(time);
    await box.getByRole("button", { name: "Log time" }).click();
    await box.waitFor({ state: "detached" });
  };
  await Promise.all([log(asha, "1h 30m"), log(ben, "45m")]);
  await ben.getByRole("button", { name: "Start timer" }).click();
  await ben.getByRole("timer").waitFor();
  await ben.waitForTimeout(1200);
  await ben.getByRole("button", { name: "Stop", exact: true }).click();
  await ben.getByRole("button", { name: "Start timer" }).waitFor();
  const minutes = (await docs(`workspaces/${wid}/timeEntries`)).reduce((n, e) => n + Number(e.minutes.integerValue ?? e.minutes.doubleValue), 0);
  const label = `${Math.floor(minutes / 60)}h ${minutes % 60}m`;

  await link(asha, /^Reports/).click();
  await asha.locator('[aria-busy="false"]').waitFor();
  const figure = (name) => asha.locator("dl > div").filter({ hasText: name }).locator("dd > span").first().textContent();
  const shown = [await figure("Open now"), await figure("Finished in"), await figure("Time tracked in")];
  t.check(shown.join() === `2,1,${label}`, `reports match the stored data: 2 open, 1 finished, ${label} (shown ${shown.join(", ")})`);
  t.check(/1 of 1|New/.test(await asha.getByRole("region", { name: "Daily updates" }).innerText()), "reports show who posted updates");
  await t.pic(asha, "reports");

  await asha.keyboard.press("Control+k");
  const find = asha.getByRole("combobox", { name: "Search the workspace" });
  for (const [q, hit] of [["venue", /Book the venue/], ["venue", /Venue checklist.*Doc/], ["general", /general.*Channel/], ["okafor", /Ben Okafor.*Message/]]) { await find.fill(q); await asha.getByRole("option", { name: hit }).waitFor(); }
  t.say("search finds a task, a doc, a channel and a person");
  await asha.keyboard.press("Escape");

  // From here Ben's page is meant to lose access, which Firestore also reports in his console.
  await ben.goto(`${W}/today`);
  await ben.getByRole("link", { name: /^Tasks/ }).waitFor();
  await asha.goto(`${W}/settings?tab=people`);
  await asha.getByRole("button", { name: "Remove Ben Okafor" }).click();
  await asha.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await ben.getByText("You can’t open this workspace").waitFor();
  t.say("removing a teammate closes their open page at once");
  await t.pic(ben, "removed");
  await ben.goto(`${W}/chat`);
  await ben.getByText("You can’t open this workspace").waitFor();
  await ben.goto(`${BASE}/join/${wid}`);
  await ben.getByText("No invitation for this account").waitFor();
  t.say("the workspace and the old invitation stay closed after a reload");
  await asha.getByText("1 person in this workspace").waitFor();
}

const parts = { work, talk, wrap };
const names = Object.keys(parts).filter((n) => !only || n === only);
const results = await Promise.allSettled(names.map((n) => parts[n]()));
results.forEach((r, i) => {
  if (r.status === "fulfilled") return console.log(`OK ${names[i]}`);
  console.log(`FAIL ${names[i]}`, r.reason.message.slice(0, 1200), r.reason.stack?.split("\n").filter((l) => l.includes("team-day.mjs")).slice(0, 2).join("\n"));
  process.exitCode = 1;
});
if (shot && process.exitCode) for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: `${shot}/fail-${i}.png` }).catch(() => {});
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
