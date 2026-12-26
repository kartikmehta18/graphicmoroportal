"use client";
import { useEffect, useEffectEvent } from "react";
import { useRouter } from "next/navigation";
import { onSnapshot, query, where } from "firebase/firestore";
import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/controls";
import { plainText } from "@/components/ui/markdown";
import { toast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth-context";
import { col } from "@/lib/data/core";
import { askLater, isPushChoice, resumePush, showLocal, turnOnPush, usePush } from "@/lib/push/client";
import { isQuiet, readPrefs, wantsItem } from "@/lib/push/rules";
import type { Notification } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

const isInApp = (url: unknown): url is string => typeof url === "string" && (url === "/start" || /^\/w\/[\w-]+\//.test(url));

/** Keeps this browser registered, and offers to turn notifications on. Mounted once for each workspace. */
export function NotificationPrompt() {
  const { uid } = useWorkspace();
  const push = usePush();
  useResume(uid);
  useOpenFromClick();
  useUnreadBadge();
  useTabNotices(push.on && push.via === "tab" && push.permission === "granted");
  if (push.support !== "ok" || push.permission !== "default" || push.later) return null;
  const turnOn = async () => {
    const answer = await turnOnPush(uid).catch(() => "default" as const);
    if (answer === "granted") toast("Notifications are on");
    else if (answer === "denied") toast("Your browser blocked notifications. Settings > Notifications shows how to allow them.", { tone: "error" });
  };
  return (
    <section aria-label="Turn on notifications" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-sun-soft px-4 py-2 text-[13px] text-sun-ink sm:px-6 short:hidden">
      <BellRing className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 basis-52 font-medium">Get notified about updates, posts and messages</p>
      <div className="flex gap-2">
        <Button size="sm" variant="primary" busy={push.busy} onClick={turnOn}>Turn on</Button>
        <Button size="sm" variant="ghost" className="text-sun-ink hover:bg-black/5 hover:text-sun-ink dark:hover:bg-white/10" onClick={askLater}>Not now</Button>
      </div>
    </section>
  );
}

/** Follows the permission too: people can change it in the browser at any time. */
function useResume(uid: string) {
  useEffect(() => {
    let status: PermissionStatus | undefined;
    let gone = false;
    const resume = () => void resumePush(uid);
    const elsewhere = (e: StorageEvent) => { if (isPushChoice(e, uid)) resume(); };
    resume();
    window.addEventListener("storage", elsewhere);
    navigator.permissions?.query({ name: "notifications" }).then((s) => {
      if (gone) return;
      status = s;
      s.addEventListener("change", resume);
    }, () => { /* older Safari: the state is read again on the next visit */ });
    return () => { gone = true; window.removeEventListener("storage", elsewhere); status?.removeEventListener("change", resume); };
  }, [uid]);
}

/** A clicked notification opens its page in this tab without reloading it. */
function useOpenFromClick() {
  const router = useRouter();
  const go = useEffectEvent((url: unknown) => { if (isInApp(url)) router.push(url); });
  useEffect(() => {
    const fromWorker = (e: MessageEvent) => {
      if (e.data?.type === "gm-where") return e.ports[0]?.postMessage({ path: location.pathname + location.search, focused: document.hasFocus() });
      if (e.data?.type !== "gm-open") return;
      e.ports[0]?.postMessage("ok");
      go(e.data.url);
    };
    const fromPage = (e: Event) => go((e as CustomEvent).detail);
    navigator.serviceWorker?.addEventListener("message", fromWorker);
    window.addEventListener("gm-open", fromPage);
    return () => { navigator.serviceWorker?.removeEventListener("message", fromWorker); window.removeEventListener("gm-open", fromPage); };
  }, []);
}

/** "(3) Inbox · GM Updates", and the number on the app icon where the system has one. */
function useUnreadBadge() {
  const { notifications } = useWorkspace();
  const unread = notifications.filter((n) => !n.read).length;
  useEffect(() => {
    const bare = () => document.title.replace(/^\(\d+\+?\) /, "");
    const mark = () => {
      const want = unread ? `(${unread > 99 ? "99+" : unread}) ${bare()}` : bare();
      if (document.title !== want) document.title = want;
    };
    mark();
    // Next.js writes a new title for every page.
    const o = new MutationObserver(mark);
    o.observe(document.head, { childList: true, subtree: true, characterData: true });
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    (unread ? nav.setAppBadge?.(unread) : nav.clearAppBadge?.())?.catch(() => {});
    // Signing out must not leave this person's number on the icon.
    return () => { o.disconnect(); document.title = bare(); nav.clearAppBadge?.()?.catch(() => {}); };
  }, [unread]);
}

/** Stands in for push while the app is open: shows new inbox items from one of the open tabs. */
function useTabNotices(active: boolean) {
  const { wid, uid } = useWorkspace();
  const { profile } = useAuth();
  const show = useEffectEvent((fresh: Notification[]) => {
    const prefs = readPrefs(profile?.prefs);
    if (isQuiet(prefs.quiet, Date.now())) return;
    const wanted = fresh.filter((n) => !n.read && wantsItem(prefs, n));
    // After a long time offline, one line is enough.
    if (wanted.length > 3) return void showLocal({ title: `${wanted.length} new notifications`, body: "Open your inbox to read them.", url: `/w/${wid}/inbox`, tag: `many-${wanted[0].id}` });
    wanted.forEach((n) => void showLocal({ title: n.title, body: plainText(n.body).slice(0, 200), url: `/w/${wid}/${n.href}`, tag: n.id }));
  });
  useEffect(() => {
    if (!active) return;
    let leads = !navigator.locks;
    const stop = new AbortController();
    // Held for as long as this tab lives; the next tab in line takes over after that.
    navigator.locks?.request(`gm-notices/${uid}/${wid}`, { signal: stop.signal }, () => {
      leads = true;
      return new Promise<void>((done) => stop.signal.addEventListener("abort", () => done()));
    }).catch(() => {});
    let known: Set<string> | null = null;
    const off = onSnapshot(query(col(wid, "notifications"), where("recipientId", "==", uid)), { includeMetadataChanges: true }, (s) => {
      // What the server already had when the page opened is old news.
      if (!known) { if (!s.metadata.fromCache) known = new Set(s.docs.map((d) => d.id)); return; }
      const seen = known;
      const fresh = s.docs.filter((d) => !seen.has(d.id));
      fresh.forEach((d) => seen.add(d.id));
      if (leads && fresh.length) show(fresh.map((d) => ({ ...d.data(), id: d.id }) as Notification));
    }, () => { /* the inbox itself reports this */ });
    return () => { off(); stop.abort(); };
  }, [active, uid, wid]);
}
