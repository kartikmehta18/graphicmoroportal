import path from "node:path";
import { defineConfig } from "vitest/config";

// These tests need the Firebase emulators: run `npm run emulators` or `npm run dev:local` first.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: {
    include: ["tests/rules/**/*.test.ts", "tests/server/**/*.test.ts"],
    env: { NEXT_PUBLIC_USE_EMULATORS: "1", APP_URL: "http://localhost:3100" },
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
