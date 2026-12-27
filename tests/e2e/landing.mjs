// The front page: Sign in for visitors, name and Log out once signed in.
// Usage: node tests/e2e/landing.mjs [screenshot folder]
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { launch, stamp, BASE } from "./helpers.mjs";
const shot = process.argv[2];
if (shot) mkdirSync(shot, { recursive: true });
const { browser, person, problems } = await launch();
try {
  const email = `asha.${stamp()}@example.com`;
  const page = await person("Asha Rao", email);
  const snap = (name) => shot && page.screenshot({ path: `${shot}/${name}.png` });
  const nav = page.locator("header");
  await page.goto(BASE);
  await nav.getByRole("link", { name: "Sign in" }).waitFor();
  assert.equal(await nav.getByRole("button", { name: "Log out" }).count(), 0);
  await snap("nav-signed-out");
  await page.signIn();
  await page.waitForURL(/\/start/);
  await page.goto(BASE);
  await nav.getByRole("button", { name: "Log out" }).waitFor();
  assert.equal(await nav.getByRole("link", { name: "Sign in" }).count(), 0);
  await nav.getByText("Asha Rao", { exact: true }).last().waitFor();
  // Test accounts have no Google photo, so give this one a picture.
  const photo = "https://lh3.googleusercontent.com/a/test-photo";
  await page.route(photo, (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#7ab"/><circle cx="48" cy="38" r="18" fill="#fff"/><circle cx="48" cy="98" r="38" fill="#fff"/></svg>' }));
  const auth = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-gmupdates";
  const headers = { Authorization: "Bearer owner", "Content-Type": "application/json" };
  const found = await (await fetch(`${auth}/accounts:lookup`, { method: "POST", headers, body: JSON.stringify({ email: [email] }) })).json();
  await fetch(`${auth}/accounts:update`, { method: "POST", headers, body: JSON.stringify({ localId: found.users[0].localId, photoUrl: photo }) });
  await page.reload();
  await nav.locator(`img[src="${photo}"]`).waitFor();
  await snap("nav-signed-in");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await nav.getByRole("button", { name: "Log out" }).waitFor();
  await snap("nav-dark");
  // When the database does not answer, the start page says so and offers a reload.
  const silent = await page.context().newPage();
  await silent.route("**/google.firestore.v1.Firestore/**", () => {});
  await silent.goto(`${BASE}/start`);
  await silent.getByText("Opening your workspace").waitFor();
  await silent.getByText("This is taking longer than usual.").waitFor();
  await silent.getByRole("button", { name: "Reload" }).waitFor();
  if (shot) await silent.screenshot({ path: `${shot}/start-slow.png` });
  await silent.close();
  await page.setViewportSize({ width: 320, height: 640 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits a small phone");
  await snap("nav-phone");
  await nav.getByRole("button", { name: "Log out" }).click();
  await nav.getByRole("link", { name: "Sign in" }).waitFor();
  await page.reload();
  await nav.getByRole("link", { name: "Sign in" }).waitFor();
  assert.deepEqual(problems, []);
  console.log("Front page: sign in and log out work.");
} finally { await browser.close(); }
