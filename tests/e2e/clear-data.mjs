// Clearing old data by date in Settings > Danger zone. Asha owns the workspace, Ben is an admin.
import { BASE, launch, newWorkspace, stamp } from "./helpers.mjs";

const shot = process.argv[2];
const { browser, person, problems } = await launch();
const DB = "http://127.0.0.1:8080/v1/projects/demo-gmupdates/databases/(default)/documents";
const admin = (path, init = {}) => fetch(`${DB}/${path}`, { ...init, headers: { Authorization: "Bearer owner", "Content-Type": "application/json" } }).then((r) => r.json());
const str = (stringValue) => ({ stringValue });
const check = (ok, what) => { if (!ok) throw new Error(`Wrong: ${what}`); console.log(`ok ${what}`); };
const token = async (email) => {
  const r = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=x", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ postBody: `id_token=${encodeURIComponent(JSON.stringify({ sub: email, email, email_verified: true }))}&providerId=google.com`, requestUri: "http://localhost", returnSecureToken: true }),
  });
  return (await r.json()).idToken;
};
const day = (ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
try {
  const id = stamp();
  const [ashaMail, benMail] = [`asha.${id}@example.com`, `ben.${id}@example.com`];
  const asha = await person("Asha Rao", ashaMail);
  const ben = await person("Ben Okoro", benMail);
  const snap = (name, p = asha) => (shot ? p.screenshot({ path: `${shot}/${name}.png` }) : null);
  const wid = await newWorkspace(asha, "Clear test");
  const uid = (await admin(`workspaces/${wid}`)).fields.ownerId.stringValue;
  await admin(`workspaces/${wid}/invites/${benMail}`, { method: "PATCH", body: JSON.stringify({ fields: { email: str(benMail), role: str("admin"), workspaceId: str(wid), workspaceName: str("Clear test"), invitedBy: str(uid), invitedByName: str("Asha Rao") } }) });
  await ben.signIn(`/join/${wid}`);
  await ben.getByRole("button", { name: "Join workspace" }).click();
  await ben.waitForURL(/\/w\//);

  const update = (d, by) => admin(`workspaces/${wid}/updates?documentId=${d}_${by}`, { method: "POST", body: JSON.stringify({ fields: {
    day: str(d), authorId: str(by), done: str(`Work of ${d}`), today: str(""), blockers: str(""), mood: { nullValue: null }, taskIds: { arrayValue: {} }, reactions: { mapValue: {} },
    createdAt: { timestampValue: `${d}T10:00:00Z` }, updatedAt: { timestampValue: `${d}T10:00:00Z` } } }) });
  for (const ago of [400, 200, 100, 2]) await update(day(ago), uid);
  const updates = async () => ((await admin(`workspaces/${wid}/updates`)).documents ?? []).length;

  const [ashaT, benT] = await Promise.all([token(ashaMail), token(benMail)]);
  const ask = async (over, t) => (await fetch(`${BASE}/api/workspace/clear`, { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: JSON.stringify({ workspaceId: wid, from: null, to: day(2), kinds: ["updates"], action: "delete", ...over }) })).status;
  const refused = [await ask({}), await ask({}, benT), await ask({ action: "count" }, benT), await ask({ to: day(-3) }, ashaT), await ask({ to: "2026-02-31" }, ashaT), await ask({ from: day(1) }, ashaT), await ask({ kinds: [] }, ashaT), await ask({ kinds: ["members"] }, ashaT)];
  check(refused.join() === "401,403,403,400,400,400,400,400", `strangers, admins and odd requests are refused (${refused})`);
  check(await updates() === 4, "and nothing was deleted by them");
  await ben.goto(`${BASE}/w/${wid}/settings?tab=danger`);
  await ben.getByRole("button", { name: "Save changes" }).waitFor();
  check(await ben.getByText("Clear old data").count() === 0, "an admin does not see it");

  await asha.goto(`${BASE}/w/${wid}/settings?tab=danger`);
  const look = asha.getByRole("button", { name: "Check what will be deleted" });
  await look.waitFor();
  check(await look.isDisabled(), "nothing is chosen at first");
  await asha.getByRole("button", { name: "Older than 6 months" }).click();
  check(await look.isDisabled(), "dates alone are not enough");
  await asha.getByRole("checkbox", { name: /Daily updates/ }).check();
  await asha.getByRole("checkbox", { name: /Chat messages/ }).check();
  await snap("chosen");
  await look.click();
  const go = asha.getByRole("button", { name: "Delete 2 items" });
  await go.waitFor();
  check(await go.isDisabled(), "it counts two, and waits for DELETE");
  await asha.getByLabel("Type DELETE to confirm").fill("DELETE");
  await go.scrollIntoViewIfNeeded();
  await snap("counted");
  await asha.getByLabel("First day").fill(day(210));
  check(await go.count() === 0, "changing the dates takes the button away");
  await look.click();
  await asha.getByRole("button", { name: "Delete 1 item" }).waitFor();
  check((await asha.getByLabel("Type DELETE to confirm").inputValue()) === "", "and asks for DELETE again");
  await asha.getByLabel("Type DELETE to confirm").fill("DELETE");
  await asha.getByRole("button", { name: "Delete 1 item" }).click();
  await asha.getByText("1 item deleted").waitFor();
  const left = (await admin(`workspaces/${wid}/updates`)).documents.map((d) => d.fields.day.stringValue).sort();
  check(left.join() === [day(400), day(100), day(2)].join(), "only the one between the two dates is gone");

  await asha.getByRole("checkbox", { name: /Daily updates/ }).check();
  await look.click();
  await asha.getByText(/^Nothing to delete/).waitFor();
  await asha.getByLabel("Last day").fill(day(300));
  await asha.getByText("Choose the first day or a later one.").waitFor();
  check(await look.isDisabled(), "dates the wrong way round are refused");

  const phone = await person("Asha Rao", ashaMail, { width: 360, height: 740 }, { colorScheme: "dark" });
  await phone.signIn();
  await phone.goto(`${BASE}/w/${wid}/settings?tab=danger`);
  await phone.getByRole("button", { name: "Older than 1 month" }).click();
  await phone.getByRole("checkbox", { name: /Daily updates/ }).check();
  await phone.getByRole("button", { name: "Check what will be deleted" }).click();
  await phone.getByRole("button", { name: "Delete 2 items" }).scrollIntoViewIfNeeded();
  check(await phone.evaluate(() => [document.documentElement, ...document.querySelectorAll("main .overflow-y-auto")].every((el) => el.scrollWidth <= el.clientWidth)), "it fits a phone");
  await snap("phone", phone);
  console.log("OK", wid);
} catch (e) { console.log("FAIL", e.message.slice(0, 1500)); process.exitCode = 1; }
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
