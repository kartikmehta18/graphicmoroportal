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
const inApp = (client) => new URL(client.url).pathname.startsWith("/w/");

/** Asks an open page something and waits a moment for the answer. Null when nobody there is listening. */
const ask = (client, message, ms) => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  const timer = setTimeout(() => resolve(null), ms);
  port1.onmessage = (e) => { clearTimeout(timer); resolve(e.data); };
  client.postMessage(message, [port2]);
});
/** The page says where it is: some browsers only tell the worker which address a tab was opened with. */
async function isReading(client, url) {
  if (client.visibilityState !== "visible") return false;
  const at = await ask(client, { type: "gm-where" }, 500);
  return !!at?.focused && at.path === url;
}

/** Safari takes the permission away when a push shows nothing, even while the page is open. */
const mustShow = /AppleWebKit/.test(self.navigator.userAgent) && !/Chrom(e|ium)\//.test(self.navigator.userAgent);
const QUIET = 10_000;

async function show(data, pushed) {
  const url = safeUrl(data?.url);
  const tag = text(data?.tag, 200);
  const tabs = pushed && mustShow ? [] : await windows();
  if ((await Promise.all(tabs.map((c) => isReading(c, url)))).includes(true)) return;
  // One line per chat. Several messages in a row replace each other and only make a sound once.
  // Any other event is only ever shown once.
  const chat = tag.startsWith("chat-");
  const last = chat ? (await self.registration.getNotifications({ tag }))[0]?.data?.rang : 0;
  const ring = chat && !(Date.now() - last < QUIET);
  await self.registration.showNotification(text(data?.title, 200) || "GM Updates", {
    body: text(data?.body, 500), icon: "/icon-192.png", data: { url, rang: chat && !ring ? last : Date.now() },
    ...(tag ? { tag, renotify: ring } : {}),
  });
}

async function open(url) {
  const all = await windows();
  // Asked first, because the address of a tab can be the one it was opened with, such as the sign-in page.
  const there = await Promise.all(all.map((c) => ask(c, { type: "gm-where" }, 400)));
  const rank = (c) => (c.focused ? 0 : c.visibilityState === "visible" ? 1 : 2);
  const tab = all.filter((c, i) => there[i] || inApp(c)).sort((a, b) => rank(a) - rank(b))[0];
  if (!tab) return self.clients.openWindow(url);
  const front = await tab.focus().catch(() => tab);
  // The page goes there itself, so half-written text in it is not lost to a reload.
  if (await ask(front, { type: "gm-open", url }, 1000)) return;
  await front.navigate(url).catch(() => self.clients.openWindow(url));
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data?.json()?.data ?? {}; } catch { /* still show something: browsers require it for every push */ }
  e.waitUntil(show(data, true));
});
self.addEventListener("message", (e) => {
  // From an open tab, when this browser cannot receive pushes.
  if (e.data?.type === "gm-show" && new URL(e.source?.url ?? "about:blank").origin === self.location.origin) e.waitUntil(show(e.data.data));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(open(safeUrl(e.notification.data?.url)));
});
