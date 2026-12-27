import type { NextConfig } from "next";
import { readTestDb } from "./lib/test-db.mjs";

const testDb = readTestDb(process.env);

const nextConfig: NextConfig = {
  // Lets tests build into their own folder while `npm run dev` keeps using .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Which database this run uses. See TEST_DB in .env.local.
  env: {
    NEXT_PUBLIC_USE_EMULATORS: testDb.on ? "1" : "",
    NEXT_PUBLIC_TEST_DB_ADDRESS: testDb.db.text,
    NEXT_PUBLIC_TEST_LOGIN_ADDRESS: testDb.login.text,
    NEXT_PUBLIC_TEST_DB_LABEL: testDb.on && !testDb.automated ? "1" : "",
  },
  serverExternalPackages: ["firebase-admin", "nodemailer"],
  headers: async () => [{
    // No other site may show this one inside its own page and trick people into clicking here.
    source: "/:path*",
    headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ],
  }, {
    // The browser must always get the newest service worker, and it may only run code from this site.
    source: "/firebase-messaging-sw.js",
    headers: [
      { key: "Content-Type", value: "application/javascript; charset=utf-8" },
      { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
      { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ],
  }],
  experimental: {
    agentFeedback: true,
    // Test servers run beside `npm run dev`, so they give memory back as often as they can.
    turbopackMemoryEviction: process.env.NEXT_DIST_DIR ? "full" : "auto",
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
