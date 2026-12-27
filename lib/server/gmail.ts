import { createHash } from "node:crypto";
import nodemailer from "nodemailer";
import { APP_NAME } from "../constants";
import { ApiError } from "./errors";

/** Google shows app passwords in groups of four; the spaces are not part of them. */
const account = () => ({ user: process.env.SMTP_USER?.trim() ?? "", pass: process.env.SMTP_PASSWORD?.replace(/\s/g, "") ?? "" });
export const gmailReady = () => { const { user, pass } = account(); return !!user && !!pass; };

export interface GmailFailure { code?: string; command?: string; responseCode?: number; response?: string }
const overLimit = (e: GmailFailure) => /5\.4\.5|4\.2\.1|sending limit|sending quota/i.test(e.response ?? "");

/**
 * Only when Gmail certainly did not take the message: no connection was made, or it answered "try later".
 * A connection lost halfway is not tried again, because Gmail can't tell that a second copy is the same email.
 */
export const shouldRetryGmail = (e: GmailFailure) => {
  if (e.code === "EAUTH" || overLimit(e)) return false;
  return e.responseCode ? e.responseCode >= 400 && e.responseCode < 500 : e.command === "CONN" || e.code === "EDNS";
};
export function explainGmail(e: GmailFailure): ApiError {
  if (overLimit(e)) return new ApiError(503, "Gmail has reached its sending limit for today. Try again tomorrow.");
  if (e.code === "EAUTH") return new ApiError(503, "Gmail rejected the sign-in. Check SMTP_USER and SMTP_PASSWORD. The password has to be a Google app password.");
  if (!e.responseCode) return new ApiError(503, "Gmail could not be reached.");
  if (e.responseCode < 500) return new ApiError(503, "Gmail is busy. Try again in a minute.");
  return new ApiError(502, "Gmail did not accept this message. Check the address.");
}

export async function sendWithGmail({ to, subject, html, text, key }: { to: string; subject: string; html: string; text: string; key: string }): Promise<string> {
  const auth = account();
  const gmail = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  // The same email always has the same id, which lets mail programs recognise a copy.
  const messageId = `<${createHash("sha256").update(key).digest("hex").slice(0, 32)}@gm-updates>`;
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        // Gmail only sends as the account that signs in, so EMAIL_FROM does not apply here.
        await gmail.sendMail({ from: { name: APP_NAME, address: auth.user }, to, subject, html, text, messageId, disableFileAccess: true, disableUrlAccess: true });
        console.info(`[email] sent through Gmail (${key.split("/")[0]})`);
        return messageId;
      } catch (e) {
        const f = e as GmailFailure;
        if (attempt === 2 || !shouldRetryGmail(f)) {
          console.error(`[email] Gmail failed: ${f.code ?? "unknown"} (${f.responseCode ?? "no answer"}) for ${key.split("/")[0]}`);
          throw explainGmail(f);
        }
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      }
    }
  } finally { gmail.close(); }
}
