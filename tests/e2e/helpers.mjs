// Browser helpers for the local emulator setup (npm run dev:local).
import { chromium } from "playwright";

export const BASE = process.env.BASE_URL ?? "http://localhost:3100";

export async function launch() {
  const browser = await chromium.launch({ channel: "chrome" });
  const problems = [];
  /** A separate signed-in person. */
  const person = async (name, email, viewport = { width: 1360, height: 850 }, options = {}) => {
    const context = await browser.newContext({ viewport, ...options });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.setDefaultNavigationTimeout(60_000); // the dev server compiles pages on demand
    page.on("console", (m) => m.type() === "error" && problems.push(`[${name}] ${m.text().slice(0, 400)}${/^Failed to load/.test(m.text()) ? ` ${m.location().url}` : ""}`));
    page.on("pageerror", (e) => problems.push(`[${name}] ${e.message.slice(0, 400)}`));
    page.asked = [];
    const began = Date.now();
    const note = (what, r) => /Firestore|identitytoolkit|securetoken/.test(r.url()) && page.asked.length < 200 && page.asked.push(`${Date.now() - began}ms ${what} ${r.method()} ${r.url().replace(/^.*?\/\/[^/]+/, "").slice(0, 160)} ${(r.postData() ?? "").slice(0, 300)}`);
    for (const [event, what] of [["request", "ask"], ["requestfinished", "done"], ["requestfailed", "failed"]]) page.on(event, (r) => note(what, r));
    page.signIn = async (path = "/login") => {
      await page.goto(BASE + path);
      await page.getByLabel("Test name").fill(name);
      await page.getByLabel("Test email").fill(email);
      await page.getByRole("button", { name: "Sign in as test user" }).click();
      await page.waitForURL((u) => !u.pathname.startsWith("/login"));
    };
    return page;
  };
  return { browser, person, problems };
}
/** Signs in and creates a workspace. Returns its id. */
export async function newWorkspace(page, name) {
  await page.signIn();
  // Very rarely the start page keeps waiting. What the browser asked for until then shows where it stopped.
  await page.getByLabel("Workspace name").fill(name).catch((e) => {
    console.log(`STUCK on ${page.url()}\n${page.asked.join("\n")}`);
    throw e;
  });
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\/w\/[^/]+\/today/);
  return page.url().split("/w/")[1].split("/")[0];
}
// Test parts often start in the same millisecond, so the time alone is not unique.
export const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
