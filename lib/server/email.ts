import { Resend } from "resend";
import { adminDb, usingEmulators } from "./admin";
import { ApiError } from "./errors";
import { gmailReady, sendWithGmail } from "./gmail";
import type { Rendered } from "./templates";

export interface Email extends Rendered {
  to: string;
  /** "<event>/<entity-id>": sending twice with the same key delivers one email. */
  key: string;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const NOT_SET_UP = "Email isn’t set up on this server yet. Add SMTP_USER and SMTP_PASSWORD to its settings (see “Email” in the README).";

export const emailReady = () => usingEmulators() || gmailReady() || !!process.env.RESEND_API_KEY;
export function requireEmail() {
  if (!emailReady()) throw new ApiError(503, NOT_SET_UP);
}

/** Public address used in links. The request's own Host header is never trusted for this. */
export function appUrl() {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  // A settings file copied from someone's computer says localhost, which nobody else can open.
  const own = host && /^https?:\/\/(localhost|127\.0\.0\.1)\b/i.test(process.env.APP_URL ?? "") ? "" : process.env.APP_URL;
  const url = own || (host ? `https://${host}` : process.env.NODE_ENV === "production" ? "" : "http://localhost:3000");
  if (!url) throw new ApiError(503, "Set APP_URL to the public address of this app, so links in emails work.");
  return url.replace(/\/+$/, "");
}

type Failure = { name: string; statusCode: number | null; message: string };
const QUOTA = ["daily_quota_exceeded", "monthly_quota_exceeded"];

/** Only failures that may pass on their own: no answer from the network, 429 and 5xx. */
export const shouldRetry = (e: Failure) =>
  !QUOTA.includes(e.name) && (e.statusCode === null ? e.name === "application_error" : e.statusCode === 429 || e.statusCode >= 500);

export function explain(e: Failure): ApiError {
  if (QUOTA.includes(e.name)) return new ApiError(503, "The email service has reached its sending limit for now.");
  if (e.statusCode === 429) return new ApiError(503, "The email service is busy. Try again in a minute.");
  if (e.statusCode === 401 || /api_key/.test(e.name)) return new ApiError(503, "The email service rejected the key. Check RESEND_API_KEY.");
  if (e.statusCode === 403) return new ApiError(503, "Resend refused this address. Until your own domain is verified there, it only delivers to the address of the Resend account.");
  if (e.statusCode === null || e.statusCode >= 500) return new ApiError(503, "The email service could not be reached.");
  return new ApiError(502, "The email service did not accept this message.");
}

/** Sends one email and returns its id: through Gmail when that is set up, otherwise through Resend. In emulator mode it is stored in the devOutbox collection instead. */
export async function sendEmail(mail: Email): Promise<string> {
  const { to, subject, html, text, key } = mail;
  if (usingEmulators()) {
    const ref = adminDb().collection("devOutbox").doc(key.replaceAll("/", "_"));
    await ref.create({ to, subject, html, text, key, createdAt: Date.now() }).catch((e: { code?: number }) => { if (e.code !== 6) throw e; });
    return ref.id;
  }
  requireEmail();
  if (gmailReady()) return sendWithGmail(mail);
  const resend = new Resend(process.env.RESEND_API_KEY);
  const from = process.env.EMAIL_FROM || "GM Updates <onboarding@resend.dev>";
  for (let attempt = 0; ; attempt++) {
    const { data, error, headers } = await resend.emails.send({ from, to, subject, html, text }, { idempotencyKey: key });
    if (!error) {
      console.info(`[email] sent ${data.id} (${key.split("/")[0]})`);
      return data.id;
    }
    // The first try did arrive, and the content changed since: the person already has this email.
    if (error.name === "invalid_idempotent_request") return "already-sent";
    if (attempt === 2 || !shouldRetry(error)) {
      console.error(`[email] failed: ${error.name} (${error.statusCode ?? "no answer"}) for ${key.split("/")[0]}`);
      throw explain(error);
    }
    const asked = Number(headers?.["retry-after"]);
    await wait(asked > 0 ? Math.min(asked, 10) * 1000 : 500 * 2 ** attempt + Math.random() * 250);
  }
}
