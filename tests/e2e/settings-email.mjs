// Settings, invitations, email routes and the scheduled jobs, against the local emulators.
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const shot = process.argv[2];
const { browser, person, problems } = await launch();
const id = stamp();
const mail = (n) => `${n}.${id}@example.com`;
const step = (s) => console.log(`- ${s}`);
const check = (ok, what) => { if (!ok) throw new Error(`Check failed: ${what}`); };
const snap = (page, name) => (shot ? page.screenshot({ path: `${shot}/${name}.png` }) : null);

// Reads what the server "sent". The emulator accepts "owner" as an admin token.
const FS = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
async function outbox(to) {
  const res = await fetch(`${FS}:runQuery`, {
    method: "POST", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "devOutbox" }], where: { fieldFilter: { field: { fieldPath: "to" }, op: "EQUAL", value: { stringValue: to } } } } }),
  });
  return (await res.json()).filter((r) => r.document).map((r) => Object.fromEntries(Object.entries(r.document.fields).map(([k, v]) => [k, v.stringValue])));
}
const eventually = async (what, test) => {
  for (let i = 0; i < 40; i++) { const v = await test(); if (v) return v; await new Promise((r) => setTimeout(r, 250)); }
  throw new Error(`Timed out: ${what}`);
};
/** Calls a route from inside the page's own origin with a given token. */
const post = async (path, body, token) => {
  const r = await fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
/** An ID token for an existing test account, straight from the auth emulator. */
const token = async (email) => {
  const r = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=x", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ postBody: `id_token=${encodeURIComponent(JSON.stringify({ sub: email, email, email_verified: true }))}&providerId=google.com`, requestUri: "http://localhost", returnSecureToken: true }),
  });
  return (await r.json()).idToken;
};

try {
  const asha = await person("Asha Rao", mail("asha"));
  const wid = await newWorkspace(asha, "Northwind Studio");
  const settings = (tab) => `${BASE}/w/${wid}/settings?tab=${tab}`;

  await asha.goto(settings("people"));
  await asha.getByLabel("Email addresses").fill("not-an-address");
  await asha.getByRole("button", { name: "Send invitations" }).click();
  await asha.getByText(/not an email address/).waitFor();
  await asha.getByLabel("Email addresses").fill(`${mail("ben")}, ${mail("mira")}\n${mail("late")}`);
  await asha.getByRole("button", { name: "Send invitations" }).click();
  await asha.getByText(/Invitation emailed to/).waitFor();
  await asha.getByText("Email sent.").nth(2).waitFor();
  await snap(asha, "people-invited");
  const [invitation] = await eventually("invitation email", async () => { const m = await outbox(mail("ben")); return m.length && m; });
  check(invitation.html.includes(`/join/${wid}`) && invitation.text.includes("Asha Rao"), "invitation links to the workspace");
  step("three invitations sent and stored");

  await asha.getByRole("button", { name: `Cancel the invitation for ${mail("late")}` }).click();
  await asha.getByText(`Invitation for ${mail("late")} cancelled`).waitFor();
  await asha.getByRole("button", { name: `Send the email to ${mail("mira")} again` }).click();
  await eventually("second email", async () => (await outbox(mail("mira"))).length === 2);
  step("cancel and resend work");

  const ben = await person("Ben Ortiz", mail("ben"));
  await ben.goto(`${BASE}/join/${wid}`);
  await ben.getByLabel("Test name").fill("Ben Ortiz");
  await ben.getByLabel("Test email").fill(mail("ben"));
  await ben.getByRole("button", { name: "Sign in as test user" }).click();
  await ben.getByRole("button", { name: "Join workspace" }).click();
  await ben.waitForURL(/\/today/);
  await ben.goto(settings("people"));
  await ben.getByText("Asha Rao").first().waitFor();
  check(!(await ben.getByRole("button", { name: "Send invitations" }).count()), "members have no invite form");
  await ben.goto(settings("workspace"));
  await ben.getByText("Only admins can change these settings").waitFor();
  check(!(await ben.getByRole("button", { name: "Danger zone" }).count()), "members have no danger zone");
  await snap(ben, "workspace-readonly");
  step("Ben joined and sees read-only settings");

  const [ashaT, benT] = await Promise.all([token(mail("asha")), token(mail("ben"))]);
  const statuses = [
    (await post("/api/email/invite", { workspaceId: wid, email: mail("mira") })).status,
    (await post("/api/email/invite", { workspaceId: wid, email: mail("mira") }, "nonsense")).status,
    (await post("/api/email/invite", { workspaceId: wid, email: mail("mira") }, benT)).status,
    (await post("/api/email/invite", { workspaceId: wid, email: "victim@example.com" }, ashaT)).status,
    (await post("/api/email/invite", { workspaceId: wid, email: mail("mira"), subject: "x" }, ashaT)).status,
    (await post("/api/email/notification", { workspaceId: wid, notificationId: "nope" }, benT)).status,
    (await post("/api/workspace/delete", { workspaceId: wid, confirmName: "Northwind Studio" }, benT)).status,
    (await post("/api/workspace/delete", { workspaceId: wid, confirmName: "Wrong" }, ashaT)).status,
  ];
  check(statuses.join() === "401,401,403,404,400,404,403,400", `refusals, got ${statuses}`);
  const again = await post("/api/email/invite", { workspaceId: wid, email: mail("mira") }, ashaT);
  check(again.body.sent === false && (await outbox(mail("mira"))).length === 2, "the same invitation is not emailed twice");
  step("routes refuse outsiders, members and made-up ids");

  // Notifications are written by the browser under the rules, so do the same with each person's token.
  const uidOf = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url")).user_id;
  const [ashaId, benId] = [ashaT, benT].map(uidOf);
  const notify = async (key, over = {}, as = ashaT) => {
    const f = { recipientId: benId, actorId: ashaId, kind: "mention", title: "Asha <b>mentioned</b> you", body: "Can you check <script>?", href: "chat/abc?thread=1", ...over };
    const r = await fetch(`${FS}/workspaces/${wid}/notifications?documentId=${key}`, {
      method: "POST", headers: { Authorization: `Bearer ${as}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { stringValue: v }])), read: { booleanValue: false } } }),
    });
    return r.status;
  };
  const send = (key, t = ashaT) => post("/api/email/notification", { workspaceId: wid, notificationId: key }, t);
  check((await notify("n1")) === 200 && (await notify("n2", { kind: "comment" })) === 200, "notifications saved");
  check((await notify("n3", { href: "https://bad.example/x" })) === 403, "a notification cannot link to another site");
  await notify("n3", { href: "https://bad.example/x" }, "owner"); // past the rules, to test the email on its own
  check((await send("n1", benT)).status === 404, "only the actor can ask for the email");
  const both = await Promise.all([send("n1"), send("n1")]);
  check(both.filter((r) => r.body.sent).length === 1, "two requests send one email");
  check((await send("n2")).status === 400, "other kinds are not emailed");
  check((await send("n3")).body.sent, "second mention sent");
  const mentions = (await outbox(mail("ben"))).filter((m) => m.key.startsWith("mention/"));
  check(mentions.length === 2 && mentions.every((m) => !m.html.includes("<script>") && !m.html.includes("bad.example")), "mention emails are escaped and link home");
  await ben.goto(settings("notifications"));
  await ben.getByRole("switch", { name: /mentions me/ }).click();
  await ben.locator('[role=switch][aria-label*="mentions me"][aria-checked=false]').waitFor();
  await notify("n4");
  await eventually("saved preference", async () => (await send("n4")).body.reason === "turned-off");
  await ben.goto(settings("workspace"));
  step("mention emails: once, escaped, only from their author, and off when turned off");

  await asha.goto(settings("people"));
  await asha.getByLabel("Role of Ben Ortiz").selectOption("admin");
  await asha.getByText("Ben Ortiz is now an admin").waitFor();
  await ben.getByRole("button", { name: "Save changes" }).waitFor();
  step("role change reaches Ben live");

  await asha.goto(settings("me"));
  await asha.getByLabel("Job title").fill("Studio lead");
  await asha.getByRole("button", { name: "Save profile" }).click();
  await asha.getByText("Profile saved").waitFor();
  await asha.goto(settings("notifications"));
  await asha.getByRole("switch", { name: /Daily digest/ }).click();
  await asha.locator('[role=switch][aria-label*="Daily digest"][aria-checked=false]').waitFor();
  await asha.goto(settings("me"));
  await snap(asha, "profile");
  await asha.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Dark", pressed: false }).click();
  await asha.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Dark", pressed: true }).waitFor();
  await asha.waitForTimeout(400);
  await snap(asha, "profile-dark");
  await asha.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Light" }).click();
  step("profile, email choice and theme saved");

  await asha.goto(settings("workspace"));
  await asha.getByLabel("Name").fill("Northwind & Co");
  await asha.getByLabel("Timezone").selectOption("UTC");
  await asha.getByLabel("Send after").selectOption("0");
  await asha.getByRole("button", { name: "Save changes" }).click();
  await asha.getByText("Workspace saved").waitFor();
  await snap(asha, "workspace");

  const cron = async (secret) => { const r = await fetch(`${BASE}/api/cron`, { headers: secret ? { Authorization: `Bearer ${secret}` } : {} }); return { status: r.status, body: await r.json() }; };
  check((await cron()).status === 401 && (await cron("wrong")).status === 401, "cron needs its secret");
  const ran = await cron(process.env.CRON_SECRET ?? "local-cron-secret");
  check(ran.status === 200, `cron ran: ${JSON.stringify(ran)}`);
  console.log("  cron:", JSON.stringify(ran.body));
  const digests = async (n) => (await outbox(mail(n))).filter((m) => m.key.startsWith("digest/"));
  if (![0, 6].includes(new Date().getUTCDay())) await eventually("Ben's digest", async () => (await digests("ben")).length === 1);
  check((await digests("asha")).length === 0, "Asha turned the digest off");
  step("cron runs only with the secret");

  const phone = await person("Asha Rao", mail("asha"), { width: 390, height: 844 });
  await phone.signIn();
  for (const tab of ["people", "me", "notifications", "workspace", "danger"]) {
    await phone.goto(settings(tab));
    await phone.getByRole("heading", { level: 2 }).first().waitFor();
    await phone.waitForTimeout(500);
    check(await phone.evaluate(() => [document.documentElement, ...document.querySelectorAll("main .overflow-y-auto")].every((el) => el.scrollWidth <= el.clientWidth)), `${tab} fits a phone`);
    await snap(phone, `phone-${tab}`);
  }
  step("fits 390px");

  await ben.goto(settings("people"));
  await ben.getByRole("button", { name: "Leave" }).click();
  await ben.getByRole("button", { name: "Leave workspace" }).click();
  await ben.waitForURL(/\/start/);
  await asha.goto(settings("people"));
  await asha.getByText("1 person in this workspace").waitFor();
  step("Ben left");

  await asha.goto(settings("danger"));
  await asha.getByLabel(/Type/).fill("Northwind & Co");
  await snap(asha, "danger");
  await asha.getByRole("button", { name: "Delete workspace" }).click();
  await asha.waitForURL(/\/start/);
  await asha.getByLabel("Workspace name").waitFor();
  const left = await (await fetch(`${FS}/workspaces/${wid}/spaces`, { headers: { Authorization: "Bearer owner" } })).json();
  check(!left.documents, "nothing is left of the workspace");
  console.log("OK", wid);
} catch (e) { console.log("FAIL", e.message.slice(0, 1500)); process.exitCode = 1; }
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
