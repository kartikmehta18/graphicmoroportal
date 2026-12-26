// Shows notifications and opens the right page when one is clicked. It loads no other scripts and caches nothing.
const FALLBACK = "/start";
const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

/** Only pages inside a workspace on this site. Anything else opens the start page. */
function safeUrl(v) {
  if (typeof v !== "string" || !v.startsWith("/w/")) return FALLBACK;
  try {
    const u = new URL(v, self.location.origin);
    return u.origin === self.location.origin && u.pathname.startsWith("/w/") ? u.pathname + u.search : FALLBACK;
  } catch {
    return FALLBACK;
  }
}
const windows = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });
const pathOf = (client) => { const u = new URL(client.url); return u.pathname + u.search; };

async function show(data) {
  const url = safeUrl(data?.url);
  const tag = text(data?.tag, 200);
  const reading = (await windows()).some((c) => c.focused && c.visibilityState === "visible" && pathOf(c) === url);
  if (reading) return;
  await self.registration.showNotification(text(data?.title, 200) || "GM Updates", {
    body: text(data?.body, 500), icon: "/icon-192.png", data: { url },
    // One line per chat, with a new sound for each message. Any other event is only ever shown once.
    ...(tag ? { tag, renotify: tag.startsWith("chat-") } : {}),
  });
}

/** Asks an open tab to go to the page itself, so half-written text in it is not lost to a reload. */
const ask = (client, url) => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  const timer = setTimeout(() => resolve(false), 1000);
  port1.onmessage = () => { clearTimeout(timer); resolve(true); };
  client.postMessage({ type: "gm-open", url }, [port2]);
});
async function open(url) {
  const tabs = (await windows()).filter((c) => pathOf(c) === url || new URL(c.url).pathname.startsWith("/w/"));
  const rank = (c) => (pathOf(c) === url ? 0 : c.focused ? 1 : c.visibilityState === "visible" ? 2 : 3);
  const tab = tabs.sort((a, b) => rank(a) - rank(b))[0];
  if (!tab) return self.clients.openWindow(url);
  const front = await tab.focus().catch(() => tab);
  if (pathOf(tab) === url || (await ask(front, url))) return;
  await front.navigate(url).catch(() => self.clients.openWindow(url));
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data?.json()?.data ?? {}; } catch { /* still show something: browsers require it for every push */ }
  e.waitUntil(show(data));
});
self.addEventListener("message", (e) => {
  // From an open tab, when this browser cannot receive pushes.
  if (e.data?.type === "gm-show" && new URL(e.source?.url ?? "about:blank").origin === self.location.origin) e.waitUntil(show(e.data.data));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(open(safeUrl(e.notification.data?.url)));
});
