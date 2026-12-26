import { createHash, timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/server/admin";
import { ApiError } from "@/lib/server/errors";
import { respond } from "@/lib/server/http";
import { runJobs } from "@/lib/server/jobs";

export const maxDuration = 60;
const digest = (s: string) => createHash("sha256").update(s).digest();

export const GET = (req: Request) => respond(async () => {
  const given = req.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new ApiError(503, "Scheduled jobs are off. Set CRON_SECRET on the server to turn them on.");
  if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) throw new ApiError(401, "Wrong or missing CRON_SECRET.");
  return runJobs(adminDb(), Date.now());
});
