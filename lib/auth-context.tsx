"use client";
import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { doc } from "firebase/firestore";
import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut as fbSignOut, type User } from "firebase/auth";
import { auth, db, startAnalytics, usingEmulators } from "./firebase";
import { ensureProfile } from "./data/workspaces";
import { useLiveDoc } from "./live";
import type { UserProfile } from "./types";

interface AuthState {
  /** undefined while the saved session is being restored. */
  user: User | null | undefined;
  profile: UserProfile | null;
}
const Ctx = createContext<AuthState>({ user: undefined, profile: null });
export const useAuth = () => use(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    void startAnalytics();
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) ensureProfile(u).catch((e) => console.error("Could not save the profile", e));
    });
  }, []);
  const { data: profile } = useLiveDoc<UserProfile>(user ? `users/${user.uid}` : null, () => doc(db, "users", user!.uid));
  return <Ctx value={{ user, profile }}>{children}</Ctx>;
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await signInWithPopup(auth, provider);
}
/** Local emulator only: signs in as a made-up Google account. */
export async function signInAsTestUser(name: string, email: string) {
  if (!usingEmulators) throw new Error("Test sign-in works only with the Firebase emulators.");
  const token = JSON.stringify({ sub: email, email, name, email_verified: true });
  await signInWithCredential(auth, GoogleAuthProvider.credential(token));
}
export async function signOut() {
  // The next person in this browser must not get this person's notifications.
  try { await (await import("./push/client")).releasePush(); } catch { /* offline: signing out matters more */ }
  await fbSignOut(auth);
}

export function authErrorMessage(e: unknown): string | null {
  const code = (e as { code?: string })?.code ?? "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return null;
  if (code === "auth/popup-blocked") return "Your browser blocked the Google window. Allow pop-ups for this site and try again.";
  if (code === "auth/configuration-not-found" || code === "auth/operation-not-allowed") return "Google sign-in is not turned on for this Firebase project yet. See “Turn on Google sign-in” in the README.";
  if (code === "auth/unauthorized-domain") return "This web address is not on the Firebase list of authorized domains. Add it under Authentication → Settings.";
  if (code === "auth/network-request-failed") return "Could not reach Google. Check your connection and try again.";
  return "Sign-in did not work. Try again in a moment.";
}
