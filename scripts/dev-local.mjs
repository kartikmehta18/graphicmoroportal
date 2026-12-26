// Runs the app against the local Firebase emulators: no real data, no Google account needed.
import { spawn } from "node:child_process";

const port = process.env.PORT ?? "3100";
const env = { ...process.env, NEXT_PUBLIC_USE_EMULATORS: "1", NEXT_DIST_DIR: process.env.NEXT_DIST_DIR ?? ".next-e2e", CRON_SECRET: process.env.CRON_SECRET ?? "local-cron-secret", APP_URL: `http://localhost:${port}` };
const run = (cmd) => spawn(cmd, { stdio: "inherit", shell: true, env });
const children = [run("npm run emulators"), run(`npx next dev -p ${port}`)];
const stop = () => { children.forEach((c) => c.kill()); process.exit(); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
