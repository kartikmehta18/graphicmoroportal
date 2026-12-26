// `npm run dev`. TEST_DB in .env.local picks the database: true = test, false or empty = real.
// For the test database it also starts the Firebase emulators, and saves their data when you stop.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { readTestDb } from "../lib/test-db.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (text) => { console.error(`\n  ${text}\n`); process.exit(1); };
const isOpen = ({ host, port }) => new Promise((resolve) => {
  const s = connect({ host, port, timeout: 1500 });
  const end = (ok) => { s.destroy(); resolve(ok); };
  s.once("connect", () => end(true)).once("error", () => end(false)).once("timeout", () => end(false));
});

const file = path.join(root, ".env.local");
const settings = { ...(existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {}), ...process.env };
let test;
try { test = readTestDb(settings); } catch (e) { fail(`${e.message} Fix it in .env.local.`); }

const folder = path.resolve(root, test.folder || ".test-db");
const saved = path.join(folder, "firebase-export-metadata.json");
const hub = { host: "127.0.0.1", port: test.db.port + 1000 };
const mine = test.on && !test.automated;
const local = [test.db.host, test.login.host].every((h) => h === "127.0.0.1" || h === "localhost");
let emulatorPid = 0;

async function startTestDb() {
  const open = [await isOpen(test.db), await isOpen(test.login)];
  if (open[0] && open[1]) return console.log("  The test database is already running, so it is used as it is.");
  if (!local) fail(`No test database answers at ${test.db.text} and ${test.login.text}. Start it on that computer first.`);
  if (open[0] || open[1]) fail(`Another program uses ${open[0] ? test.db.text : test.login.text}. Change that address in .env.local.`);
  // Saving replaces the whole folder, so never accept one that holds anything else.
  if (existsSync(folder) && readdirSync(folder).length && !existsSync(saved)) fail(`TEST_DB_FOLDER (${folder}) already holds other files. Choose an empty or new folder.`);

  const config = path.join(root, ".test-db.firebase.json");
  writeFileSync(config, JSON.stringify({
    firestore: { rules: "firestore.rules", indexes: "firestore.indexes.json" },
    emulators: { auth: test.login, firestore: test.db, hub, logging: { host: "127.0.0.1", port: hub.port + 1 }, ui: { enabled: false }, singleProjectMode: true },
  }, ["firestore", "rules", "indexes", "emulators", "auth", "hub", "logging", "ui", "enabled", "singleProjectMode", "host", "port"], 2));
  const log = path.join(root, "test-db-debug.log");
  const command = `firebase emulators:start --config "${config}" --project demo-gmupdates --only auth,firestore${existsSync(saved) ? ` --import "${folder}"` : ""} > "${log}" 2>&1`;
  const env = { ...process.env, JAVA_TOOL_OPTIONS: process.env.JAVA_TOOL_OPTIONS ?? "-Xmx900m" };
  // It gets its own hidden window: Ctrl+C here must not end it before its data is saved.
  if (process.platform === "win32") {
    const ps = "(Start-Process -FilePath cmd.exe -ArgumentList $env:GM_TEST_DB_ARGS -WindowStyle Hidden -PassThru).Id";
    const out = spawnSync("powershell.exe", ["-NoProfile", "-Command", ps], { cwd: root, env: { ...env, GM_TEST_DB_ARGS: `/d /s /c "${command}"` }, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    emulatorPid = Number(out.stdout?.trim());
  } else {
    const child = spawn(command, { cwd: root, env, shell: true, detached: true, stdio: "ignore" });
    child.unref();
    emulatorPid = child.pid ?? 0;
  }
  console.log("  Starting the test database. This can take a minute.");
  for (let i = 0; i < 180; i++) {
    if (await isOpen(test.db) && await isOpen(test.login) && await isOpen(hub)) {
      // Its very first request is slow, which would make the app look offline. Do that one here.
      await fetch(`http://${test.db.text}/v1/projects/demo-gmupdates/databases/(default)/documents/workspaces?pageSize=1`, { headers: { Authorization: "Bearer owner" }, signal: AbortSignal.timeout(60_000) }).catch(() => {});
      return;
    }
    try { process.kill(emulatorPid, 0); } catch { break; }
    await wait(1000);
  }
  killTestDb();
  fail(`The test database did not start. It needs Java and "npm install -g firebase-tools". Details: ${log}`);
}

function killTestDb() {
  if (!emulatorPid) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(emulatorPid), "/T", "/F"], { stdio: "ignore" });
  else try { process.kill(-emulatorPid, "SIGTERM"); } catch { /* already gone */ }
  emulatorPid = 0;
}

let stopping = false;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  if (emulatorPid) {
    try {
      const res = await fetch(`http://${hub.host}:${hub.port}/_admin/export`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: folder, initiatedBy: "npm run dev" }), signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error((await res.json()).message);
      console.log(`\n  Test data saved in ${folder}`);
    } catch (e) { console.error(`\n  The test data could not be saved: ${e.message}`); }
    killTestDb();
  }
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => void stop(0));

if (!test.on) console.log("\n  Database: REAL (TEST_DB is false or empty in .env.local)\n");
else {
  console.log(`\n  Database: TEST at ${test.db.text}`);
  if (mine) await startTestDb();
  console.log("  Sign in with any made-up name. Nothing here touches the real database.\n");
}
if (!stopping) {
  const next = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "dev", ...process.argv.slice(2)], { cwd: root, stdio: "inherit" });
  next.on("exit", (code) => void stop(code ?? 0));
}
