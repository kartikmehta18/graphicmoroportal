"use client";
import { useSyncExternalStore } from "react";
import { deleteDoc, doc, getDoc } from "firebase/firestore";
import { app, auth, db, usingEmulators } from "../firebase";
import { callApi } from "../data/core";

/** What this browser can do, and what it is doing. */
export interface PushState {
  /** "install" = iPhone or iPad where the app is not on the Home Screen. "insecure" = not https. */
  support: "loading" | "ok" | "install" | "insecure" | "none";
  permission: NotificationPermission;
  /** This person wants notifications in this browser. */
  on: boolean;
  /** "push" also arrives with the app closed, "tab" only while it is open. */
  via: "push" | "tab" | null;
  /** Why it is only "tab", for people to act on. */
  problem: string | null;
  /** "Not now" was pressed less than 14 days ago. */
  later: boolean;
  busy: boolean;
}
export interface LocalNotice { title: string; body: string; url: string; tag: string }

const START: PushState = { support: "loading", permission: "default", on: false, via: null, problem: null, later: true, busy: false };
const DAY = 86_400_000;
const LATER = "gm-push-later";
const DEVICE = "gm-push-device";
const KEY = "gm-push-key";
const mineKey = (uid: string) => `gm-push/${uid}`;
/** `off` is a choice this person made in this browser. `token` and `at` belong to the last registration. */
type Saved = { off?: true; token?: string; at?: number };

let state = START;
const listeners = new Set<() => void>();
const set = (patch: Partial<PushState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
export const usePush = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state, () => START);

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, v: string | null) => { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); } catch { /* private mode: lasts for this visit */ } };
const savedFor = (uid: string): Saved => { try { return JSON.parse(read(mineKey(uid)) ?? "{}") as Saved; } catch { return {}; } };
const save = (uid: string, s: Saved) => write(mineKey(uid), JSON.stringify(s));

let memoryId = "";
/** Names this browser. It stays the same for everyone who signs in here. */
export function deviceId(): string {
  const id = read(DEVICE) ?? (memoryId || crypto.randomUUID());
  if (!memoryId) { memoryId = id; write(DEVICE, id); }
  return id;
}
export const deviceRef = (uid: string, id: string) => doc(db, "users", uid, "devices", id);

function support(): PushState["support"] {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  if (!window.isSecureContext) return "insecure";
  if (!("Notification" in window)) return ios && !matchMedia("(display-mode: standalone)").matches ? "install" : "none";
  return "ok";
}
export function browserLabel(ua = navigator.userAgent): string {
  const pick = (list: [RegExp, string][], other: string) => list.find(([r]) => r.test(ua))?.[1] ?? other;
  const browser = pick([[/Edg/, "Edge"], [/OPR/, "Opera"], [/SamsungBrowser/, "Samsung Internet"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]], "Browser");
  const system = pick([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Macintosh/, "Mac"], [/CrOS/, "ChromeOS"], [/Linux/, "Linux"]], "");
  return system ? `${browser} on ${system}` : browser;
}
const within = <T,>(ms: number, work: Promise<T>) => Promise.race([work, new Promise<never>((_, no) => { setTimeout(() => no(new Error("timeout")), ms); })]);

async function worker(): Promise<ServiceWorkerRegistration> {
  if (!("serviceWorker" in navigator)) throw new Error("no service worker");
  const reg = await navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/", updateViaCache: "none" });
  await within(15_000, navigator.serviceWorker.ready);
  return reg;
}
async function newToken(): Promise<string> {
  const reg = await worker();
  if (usingEmulators) return `emulator-${deviceId()}`; // the local setup never talks to Google
  const { getMessaging, getToken, isSupported } = await import("firebase/messaging");
  if (!(await isSupported())) throw new Error("push is not supported");
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || "";
  // A subscription only works with the key it was made with.
  if ((read(KEY) ?? vapidKey) !== vapidKey) await dropToken();
  write(KEY, vapidKey);
  return within(30_000, getToken(getMessaging(app), { vapidKey: vapidKey || undefined, serviceWorkerRegistration: reg }));
}
/**
 * Ends this browser's push subscription, so nothing more reaches it, whoever it was for, and clears what is on the screen.
 * Done by the browser itself: Firebase's deleteToken needs the network first. getToken notices and makes a new token.
 */
async function dropToken() {
  const reg = await navigator.serviceWorker?.getRegistration("/");
  if (!reg) return;
  (await reg.getNotifications().catch(() => [])).forEach((n) => n.close());
  await (await reg.pushManager?.getSubscription())?.unsubscribe();
}

/** Registers this browser, or falls back to showing notifications from the open tab. */
let connecting: { uid: string; done: Promise<void> } | null = null;
function connect(uid: string): Promise<void> {
  if (connecting?.uid !== uid) {
    const run = { uid, done: register(uid).finally(() => { if (connecting === run) connecting = null; }) };
    connecting = run;
  }
  return connecting!.done;
}
async function register(uid: string) {
  set({ on: true, busy: true });
  const stillMe = () => auth.currentUser?.uid === uid;
  let token: string;
  try { token = await newToken(); } catch (e) {
    console.warn("This browser can’t receive push messages", e);
    if (stillMe()) set({ via: "tab", busy: false, problem: "This browser could not connect to its notification service. A private window, a strict tracking setting or a missing web push key can cause this." });
    return;
  }
  if (!stillMe()) return;
  try {
    const saved = savedFor(uid);
    const again = saved.token === token;
    const listed = again && Date.now() - (saved.at ?? 0) < DAY && await getDoc(deviceRef(uid, deviceId())).then((d) => d.exists(), () => true);
    if (!listed) {
      const send = (again: boolean) => callApi<{ result: "saved" | "removed" | "expired" }>("/api/push/register", { deviceId: deviceId(), token, label: browserLabel(), again });
      const { result } = await send(again);
      // Removed from the list on another device: stay off until this person turns it on here.
      if (result === "removed") { save(uid, { off: true }); set({ on: false, via: null, problem: null, busy: false }); return; }
      if (result === "expired") {
        await dropToken();
        token = await newToken();
        await send(false);
      }
      if (!stillMe()) {
        // Signed out in the meantime. Whoever is next here takes the token over, or ends it.
        if (auth.currentUser) save(uid, { token }); else await dropToken();
        return;
      }
      save(uid, { token, at: Date.now() });
    }
    set({ via: usingEmulators ? "tab" : "push", problem: usingEmulators ? "The local test setup never sends real push messages." : null, busy: false });
  } catch (e) {
    if (stillMe()) set({ via: "tab", busy: false, problem: e instanceof Error ? e.message : "This browser could not be registered." });
  }
}

/** Reads the current state for this person and reconnects quietly. Never opens the browser's question. */
export async function resumePush(uid: string) {
  const s = support();
  const permission = s === "ok" ? Notification.permission : "default";
  const later = Date.now() - Number(read(LATER) ?? 0) < 14 * DAY;
  const { off, token } = savedFor(uid);
  set({ support: s, permission, later, ...(permission !== "granted" || off ? { on: false, via: null, problem: null } : {}) });
  if (permission !== "granted") {
    if (token) { save(uid, {}); void deleteDoc(deviceRef(uid, deviceId())).catch(() => {}); }
    return;
  }
  if (!off) return connect(uid);
  // Someone else's session ended here without signing out: their notifications must not keep coming.
  let others: string[] = [];
  try { others = Object.keys(localStorage).filter((k) => k.startsWith("gm-push/") && k !== mineKey(uid) && localStorage.getItem(k)?.includes('"token"')); } catch { /* no storage, no leftovers */ }
  if (others.length) { others.forEach((k) => write(k, null)); await dropToken().catch(() => {}); }
}
/** Call this straight from a click: browsers only show their question then. */
export async function turnOnPush(uid: string): Promise<NotificationPermission> {
  const permission = await Notification.requestPermission();
  set({ permission });
  if (permission === "granted") { save(uid, {}); await connect(uid); }
  return permission;
}
export async function turnOffPush(uid: string) {
  set({ busy: true });
  save(uid, { off: true });
  const gone = await Promise.allSettled([within(10_000, deleteDoc(deviceRef(uid, deviceId()))), within(10_000, dropToken())]);
  set({ on: false, via: null, problem: null, busy: false });
  if (gone.every((g) => g.status === "rejected")) throw new Error("The server could not be reached.");
}
/** Before signing out. The next person here must not get these notifications. Never holds up signing out for long. */
export async function releasePush() {
  const uid = auth.currentUser?.uid;
  if (!uid || (!savedFor(uid).token && !state.on)) return;
  // A registration that is still on its way must not arrive after this.
  if (connecting) await within(3000, connecting.done).catch(() => {});
  write(mineKey(uid), null);
  await Promise.allSettled([within(3000, deleteDoc(deviceRef(uid, deviceId()))), within(3000, dropToken())]);
  set({ on: false, via: null, problem: null, busy: false });
}
/** Turned on or off, or "Not now", in another tab. */
export const isPushChoice = (e: StorageEvent, uid: string) => !!e.newValue && (e.key === LATER || e.key === mineKey(uid));
export function askLater() {
  write(LATER, String(Date.now()));
  set({ later: true });
}

/** Shows a notification from this tab. The service worker does it, so a click works the same as for a push. */
export async function showLocal(n: LocalNotice) {
  try {
    const reg = await worker();
    if (!reg.active) throw new Error("not active");
    reg.active.postMessage({ type: "gm-show", data: n });
  } catch {
    const shown = new Notification(n.title, { body: n.body, tag: n.tag, icon: "/icon-192.png" });
    shown.onclick = () => { window.focus(); window.dispatchEvent(new CustomEvent("gm-open", { detail: n.url })); shown.close(); };
  }
}
