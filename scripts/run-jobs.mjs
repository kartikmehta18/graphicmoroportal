// Calls the scheduled jobs every minute: posts that are due and daily digests.
// Use it on your own computer or server when no other scheduler calls /api/cron.
// Reads CRON_SECRET and APP_URL from the environment or .env.local. `--once` runs a single time.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("../.env.local", import.meta.url));
if (existsSync(file)) process.loadEnvFile(file); // values already in the environment win
const { CRON_SECRET, APP_URL = "http://localhost:3000" } = process.env;
if (!CRON_SECRET) {
  console.error("CRON_SECRET is not set. Add it to .env.local (any long random text), restart the app, then run this again.");
  process.exit(1);
}
const url = `${APP_URL.replace(/\/+$/, "")}/api/cron`;
const once = process.argv.includes("--once");

async function tick() {
  const at = new Date().toLocaleTimeString();
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${CRON_SECRET}` }, signal: AbortSignal.timeout(90_000) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `the app answered ${res.status}`);
    const did = Object.entries(body).filter(([k, v]) => k !== "ms" && v > 0).map(([k, v]) => `${k} ${v}`).join(", ");
    console.log(`${at}  ${did || "nothing due"}`);
    return true;
  } catch (e) {
    console.error(`${at}  ${e.cause ? `could not reach ${url}. Is the app running?` : e.message}`);
    return false;
  }
}
if (once) process.exitCode = (await tick()) ? 0 : 1;
else {
  console.log(`Running jobs at ${url} every minute. Press Ctrl+C to stop.`);
  // Waits for a run to finish before planning the next one.
  for (;;) {
    await tick();
    await new Promise((r) => setTimeout(r, 60_000 - (Date.now() % 60_000)));
  }
}
