import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { ApiError } from "./errors";

export const usingEmulators = () => process.env.NEXT_PUBLIC_USE_EMULATORS === "1";
const NAME = "gm-server";

/** Accepts the downloaded key file on one line, including keys whose newlines were escaped twice. */
export function parseServiceAccount(raw: string | undefined) {
  if (!raw?.trim()) throw new ApiError(503, "The server isn’t connected to Firebase yet. Add FIREBASE_SERVICE_ACCOUNT to its settings (see “Service account” in the README).");
  try {
    const j = JSON.parse(raw) as { project_id?: string; client_email?: string; private_key?: string };
    if (j.project_id && j.client_email && j.private_key) {
      return { projectId: j.project_id, clientEmail: j.client_email, privateKey: j.private_key.replace(/\\n/g, "\n") };
    }
  } catch { /* the text is never logged: it may hold part of the key */ }
  throw new ApiError(503, "FIREBASE_SERVICE_ACCOUNT is not a complete key file. Paste the whole JSON file on one line (see “Service account” in the README).");
}

function adminApp(): App {
  const existing = getApps().find((a) => a.name === NAME);
  if (existing) return existing;
  if (usingEmulators()) {
    process.env.FIRESTORE_EMULATOR_HOST = process.env.NEXT_PUBLIC_TEST_DB_ADDRESS || "127.0.0.1:8080";
    process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.NEXT_PUBLIC_TEST_LOGIN_ADDRESS || "127.0.0.1:9099";
    return initializeApp({ projectId: "demo-gmupdates" }, NAME);
  }
  const account = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
  try {
    return initializeApp({ credential: cert(account), projectId: account.projectId }, NAME);
  } catch {
    throw new ApiError(503, "The private key in FIREBASE_SERVICE_ACCOUNT can’t be read. Generate a new key and paste the whole JSON file.");
  }
}
export const adminDb = () => getFirestore(adminApp());
export const adminAuth = () => getAuth(adminApp());
export const adminMessaging = () => getMessaging(adminApp());

/** The signed-in person behind a request, from the Firebase ID token in the Authorization header. */
export async function caller(req: Request) {
  const auth = adminAuth();
  const token = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new ApiError(401, "Sign in and try again.");
  try {
    return await auth.verifyIdToken(token);
  } catch {
    throw new ApiError(401, "Your sign-in has expired. Reload the page and try again.");
  }
}

/**
 * Verified addresses straight from Firebase Authentication. People can edit their own profile documents,
 * so an address found in Firestore must never decide where an email goes.
 */
export async function verifiedAddresses(uids: string[]) {
  const out = new Map<string, string>();
  for (let i = 0; i < uids.length; i += 100) {
    const { users } = await adminAuth().getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
    users.forEach((u) => { if (u.email && u.emailVerified && !u.disabled) out.set(u.uid, u.email); });
  }
  return out;
}
