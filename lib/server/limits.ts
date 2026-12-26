import { createHash } from "node:crypto";
import { adminDb } from "./admin";
import { ApiError } from "./errors";

/** Counts uses in a fixed window, in a collection no browser can reach. Throws 429 once the limit is passed. */
export async function limit(key: string, max: number, windowMs: number, message: string, now = Date.now()) {
  const db = adminDb();
  const ref = db.collection("rateLimits").doc(createHash("sha256").update(key).digest("hex").slice(0, 40));
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() as { start: number; count: number } | undefined;
    const fresh = !d || now - d.start >= windowMs;
    if (!fresh && d.count >= max) throw new ApiError(429, message, Math.ceil((d.start + windowMs - now) / 1000));
    tx.set(ref, fresh ? { start: now, count: 1 } : { start: d.start, count: d.count + 1 });
  });
}
