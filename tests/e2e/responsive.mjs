// Opens every page at phone, tablet, laptop and wide sizes and reports what does not fit.
// Usage: node tests/e2e/responsive.mjs [screenshot folder] [work|team|tools|public|panels] [part, like 1/2, or page names, like dashboard,doc]
import { mkdirSync } from "node:fs";
import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const [shot, only = "work", part = "1/1"] = process.argv.slice(2);
if (shot) mkdirSync(shot, { recursive: true });
const SIZES = [[320, 640], [390, 844], [844, 390], [768, 1024], [1024, 768], [1366, 768], [1920, 1080]];
const PICTURES = new Set(["320", "390", "768", "844"]);
const ROOT = "projects/demo-gmupdates/databases/(default)/documents";
const API = `http://127.0.0.1:8080/v1/${ROOT}`;
const OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" };
const enc = (v) => v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === "object" ? { mapValue: { fields: fields(v) } }
  : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const first = async (path) => (await (await fetch(`${API}/${path}`, { headers: OWNER })).json()).documents[0].name.split("/").pop();
const day = (n) => { const d = new Date(Date.now() + n * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** Runs in the page: what sticks out sideways, and what is too small to tap. */
const inspect = () => {
  const W = window.innerWidth, out = [];
  const name = (e) => `${e.tagName.toLowerCase()} "${(e.getAttribute("aria-label") || e.innerText || e.placeholder || String(e.className)).trim().replace(/\s+/g, " ").slice(0, 45)}"`;
  if (document.documentElement.scrollWidth > W) out.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${W})`);
  const shown = (e) => { const s = getComputedStyle(e); return s.visibility !== "hidden" && s.opacity !== "0"; };
  // "overflow-y-auto" also allows sideways scrolling, but then it is an accident.
  const sideways = (e) => /overflow-(x-)?auto/.test(String(e.className));
  for (const e of document.querySelectorAll("main, main *, [role=dialog] *")) if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX) && !sideways(e) && shown(e) && e.clientWidth > 60 && e.tagName !== "PRE") out.push(`slides sideways: ${name(e)}`);
  // Inside something that scrolls sideways on purpose (tables, boards, tabs) nothing is lost.
  const reachable = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.textOverflow === "ellipsis") return true; if (/auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth && (sideways(p) || p.tagName === "PRE")) return true; if (/canvas/i.test(p.getAttribute("aria-label") ?? "") || p.hasAttribute("data-canvas")) return true; } return false; };
  const seen = [];
  for (const e of document.querySelectorAll("main *, [role=dialog] *, body > div *")) {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.right < -5000 || !shown(e) || seen.some((x) => x.contains(e))) continue;
    if ((r.right > W + 1 || r.left < -1) && !e.closest(".sr-only, nextjs-portal, svg, [class*='-translate-x-full']") && !reachable(e)) { seen.push(e); out.push(`cut off at ${Math.round(r.left)}..${Math.round(r.right)}: ${name(e)}`); }
  }
  if (W < 800) for (const e of document.querySelectorAll("button, a[href], input, select, [role=button]")) {
    const r = e.getBoundingClientRect();
    if (!r.width || !shown(e) || e.closest(".sr-only, nextjs-portal, p, li p, .prose-gm a") || r.right < 0) continue;
    // .tap widens the touch area; the ends of timeline bars also have the date fields in the task panel.
    if (e.matches(".tap") || /^(Start|End) of /.test(e.getAttribute("aria-label") ?? "")) continue;
    const label = e.closest("label")?.getBoundingClientRect();
    if (Math.min(r.height, r.width) < (e.type === "checkbox" ? 20 : 22) && !e.closest("[aria-hidden=true]") && !(label && label.height >= 22)) out.push(`too small to tap ${Math.round(r.width)}x${Math.round(r.height)}: ${name(e)}`);
  }
  // Room left for the content itself, e.g. a phone held sideways.
  const scrollers = [...document.querySelectorAll("main, main *")].filter((e) => e.tagName !== "TEXTAREA" && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientWidth > W * 0.4);
  const room = Math.max(0, ...scrollers.map((e) => Math.min(e.clientHeight, window.innerHeight)));
  if (scrollers.length && room < 140 && !document.querySelector("main [aria-label='Drawing tools']")) out.push(`only ${room}px high for content`);
  return [...new Set(out)].slice(0, 9);
};

const { browser, person, problems } = await launch();
let bad = 0;
const t0 = Date.now();
try {
  const id = stamp();
  const page = await person("Asha Venkataraman-Krishnamurthy", `asha.with.a.long.address.${id}@example-company.com`, undefined, { hasTouch: true });
  page.setDefaultTimeout(40_000);
  const wid = await newWorkspace(page, "Northwind Creative Studio and Partners");
  const w = (p) => `workspaces/${wid}/${p}`;
  const [uid, spaceId, listId, channelId] = await Promise.all(["members", "spaces", "lists", "channels"].map((c) => first(w(c))));
  const now = Date.now(), by = { createdBy: uid, createdAt: now };
  const long = "Prepare the complete spring campaign photography brief for the packaging team";
  const link = "https://example.com/a/very/long/address/that/does/not/break/anywhere/campaign-spring-final-final-v7.pdf";
  const task = (o) => ({ listId, spaceId, parentId: null, title: long, description: "", statusId: "todo", priority: "high", assigneeIds: [uid], tags: ["photography", "spring-campaign"], startDate: null, dueDate: day(1), estimateMinutes: 90, checklist: [], links: [], blockedBy: [], order: 1, commentCount: 0, updatedAt: now, completedAt: null, ...by, ...o });
  const rows = [
    ["tasks/t1", task({ description: `# Brief\n\nRead ${link}\n\n| Item | Owner | Status | Notes |\n| --- | --- | --- | --- |\n| Studio | Asha | Booked | Morning only |\n\n\`\`\`\nconst aVeryLongLineOfCodeThatNeverBreaks = "${"x".repeat(90)}";\n\`\`\``, checklist: [{ id: "a", text: `${long}, twice`, done: false }], links: [{ id: "l", title: link, url: link }] })],
    ...[["doing", -3], ["todo", 0], ["todo", 6], ["done", -1], ["doing", 12]].map(([statusId, n], i) => [`tasks/s${i}`, task({ statusId, order: i + 2, title: i % 2 ? "Short job" : `${long} ${i}`, startDate: day(n - 3), dueDate: day(n), completedAt: statusId === "done" ? now - 86_400_000 : null })]),
    ["tasks/sub", task({ parentId: "t1", title: "Subtask with its own fairly long name for testing" })],
    ["tasks/t1/comments/c1", { authorId: uid, text: `See ${link}`, mentions: [], createdAt: now, editedAt: null }],
    ["fields/f1", { name: "Production budget approved", type: "money", options: [], currency: "INR", spaceId: null, order: 1, ...by }],
    [`channels/${channelId}/messages/m1`, { authorId: uid, text: `${long}. ${link}`, mentions: [], reactions: { "👍": [uid] }, replyCount: 1, lastReplyAt: now, postId: null, createdAt: now, editedAt: null }],
    [`channels/${channelId}/messages/m1/replies/r1`, { authorId: uid, text: "On it", mentions: [], reactions: {}, createdAt: now, editedAt: null }],
    [`updates/${day(0)}_${uid}`, { day: day(0), authorId: uid, done: `- ${long}\n- ${link}`, today: long, blockers: "Waiting for the printer", mood: "good", taskIds: ["t1"], reactions: {}, createdAt: now, updatedAt: now }],
    ...["scheduled", "draft", "idea"].map((status, i) => [`posts/p${i}`, { title: `${long} ${i}`, body: `${long} ${link}`, platforms: ["instagram", "facebook", "linkedin", "x"], status, scheduledAt: status === "scheduled" ? now + 86_400_000 : null, publishedAt: null, remindedAt: null, channelId: null, ownerId: uid, mediaUrl: "", updatedBy: uid, updatedAt: now, ...by }]),
    ["docs/d1", { title: `${long} and more`, content: `# Heading\n\n${long} ${link}\n\n- [ ] Tick\n\n| A | B | C | D | E |\n| --- | --- | --- | --- | --- |\n| One long cell | Two long cell | Three long cell | Four long cell | Five long cell |`, parentId: null, spaceId: null, order: 1, updatedBy: uid, updatedAt: now, ...by }],
    ["timeEntries/e1", { userId: uid, taskId: "t1", note: long, day: day(0), startedAt: now - 7_200_000, endedAt: now, minutes: 95 }],
    ["goals/g1", { name: "Launch the winter range in every region before the holidays", description: long, ownerIds: [uid], startDate: day(-20), dueDate: day(20), color: "#0B6E5A", archived: false, targets: [{ id: "a", name: "Orders from returning customers", kind: "money", start: 0, current: 1250000, target: 9000000, unit: "INR", listIds: [] }], ...by }],
    ["dashboards/b1", { name: "Everything the studio needs every morning", widgets: [["number", 3], ["tasks", 6], ["status", 4], ["workload", 6], ["completed", 8], ["goals", 6], ["updates", 6], ["posts", 6], ["time", 6], ["note", 4]].map(([type, wide], i) => ({ id: `w${i}`, type, title: `${type} for the whole studio`, w: wide, h: 3, config: type === "note" ? { text: long } : {} })), ...by }],
    ["boards/wb1", { name: "Campaign ideas for spring and summer", updatedAt: now, ...by }],
    ["boards/wb1/items/i1", { type: "note", x: 40, y: 60, w: 180, h: 140, z: 1, color: "yellow", text: long, points: [], fromId: null, toId: null, taskId: null, createdBy: uid }],
    ["forms/form1", { title: "Request new design work from the studio", description: `${long} ${link}`, thanks: "Thanks", listId, spaceId, open: true, assigneeIds: [uid], questions: ["short", "long", "email", "number", "date", "select", "multi", "checkbox"].map((type, i) => ({ id: `q${i}`, label: `Question about ${long.toLowerCase()} ${i}`, help: "A little help text", type, required: i === 0, options: /select|multi/.test(type) ? ["The first fairly long choice", "Second"] : [], mapTo: i === 0 ? "title" : "body" })), ...by }],
    ["automations/a1", { name: "When finished, tell the whole team in general", enabled: true, spaceId, listId: null, trigger: { type: "status", to: null, toKind: "done" }, conditions: [{ field: "priority", op: "is", value: "high" }], actions: [{ type: "postToChannel", channelId, text: long }, { type: "addTag", tag: "finished" }], ...by }],
    ["templates/tp1", { name: "Campaign launch checklist for the studio", description: long, kind: "list", tasks: [{ title: long, description: "", priority: null, tags: [], estimateMinutes: null, checklist: [], dueInDays: 2, subtasks: [] }], ...by }],
    ["notifications/n1", { recipientId: uid, actorId: uid, kind: "assigned", title: `Asha assigned you “${long}”`, body: long, href: `l/${listId}?task=t1`, read: false, createdAt: now }],
    ["invites/someone.with.a.long.address@example-company.com", { email: "someone.with.a.long.address@example-company.com", role: "member", workspaceId: wid, workspaceName: "Northwind", invitedBy: uid, invitedByName: "Asha", createdAt: now }],
  ];
  const res = await fetch(`${API}:commit`, { method: "POST", headers: OWNER, body: JSON.stringify({ writes: rows.map(([p, d]) => ({ update: { name: `${ROOT}/${w(p)}`, fields: fields(d) } })) }) });
  if (!res.ok) throw new Error(await res.text());

  const views = ["List", "Board", "Calendar", "Timeline"];
  const inside = (p) => `/w/${wid}/${p}`;
  const press = (role, name) => async () => { await page.getByRole(role, { name, exact: typeof name === "string" }).first().click(); };
  const GROUPS = {
    work: [["today", inside("today")], ["inbox", inside("inbox")], ...views.map((v) => [`list-${v.toLowerCase()}`, inside(`l/${listId}?view=${v.toLowerCase()}`)]), ["space", inside(`s/${spaceId}`)], ["reports", inside("reports")], ["time", inside("time")]],
    team: [["chat", inside(`chat/${channelId}`)], ["thread", inside(`chat/${channelId}?thread=m1`)], ["updates", inside("updates")], ["updates-history", inside("updates?view=history")], ["planner", inside("planner")], ["docs", inside("docs")], ["doc", inside("docs/d1")]],
    tools: [["goals", inside("goals")], ["goal", inside("goals?goal=g1")], ["dashboards", inside("dashboards")], ["dashboard", inside("dashboards/b1")], ["whiteboards", inside("whiteboards")], ["whiteboard", inside("whiteboards/wb1")], ["forms", inside("forms")], ["form-builder", inside("forms/form1")], ["automations", inside("automations")]],
    public: [["landing", "/"], ["start", "/start?choose"], ["form-public", `/f/${wid}/form1`], ["login", "/login"]],
    panels: [["task-panel", inside("today?task=t1")],
      ["new-task", inside("today"), press("button", /^New task/)],
      ["search", inside("inbox"), () => page.keyboard.press("Control+k")],
      ["settings", inside("settings")], ...["Workspace", "People", "Notifications", "Custom fields"].map((t) => [`settings-${t.split(" ")[0].toLowerCase()}`, inside("settings"), async () => { const x = page.getByRole("tab", { name: t }).or(page.getByRole("link", { name: t })).or(page.getByRole("button", { name: t, exact: true })).first(); await x.click({ timeout: 4000 }).catch(() => console.log(`   (no tab called ${t})`)); }])],
  };
  for (const [label, url, act] of GROUPS[only].filter(([label], i, all) => /^\d\/\d$/.test(part) ? Math.floor((i * part[2]) / all.length) + 1 === Number(part[0]) : part.split(",").includes(label))) {
    await page.setViewportSize({ width: 1366, height: 768 });
    if (label === "login") await page.context().clearCookies();
    // The busy test server sometimes answers 500 while it rebuilds; that is not what is measured here.
    for (let i = 0; i < 4 && (await page.goto(BASE + url, { waitUntil: "domcontentloaded" })).status() >= 500; i++) await page.waitForTimeout(1500);
    await page.waitForFunction(() => !document.querySelector("[role=status] .animate-spin") && document.body.innerText.trim().length > 40, null, { timeout: 25_000 }).catch(async () => { bad++; console.log(`LOOK ${label}: the page never finished loading`, await page.evaluate(() => [...document.querySelectorAll("[role=status]")].map((e) => `${e.closest("section")?.getAttribute("aria-label")}: ${e.innerText}`))); });
    await page.waitForTimeout(500);
    if (act) { await act(); await page.waitForTimeout(400); }
    const found = new Map();
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(180);
      for (const issue of await page.evaluate(inspect)) found.set(issue.replace(/\d+\.\.\d+|\(\d+ > \d+\)/, ""), [...(found.get(issue.replace(/\d+\.\.\d+|\(\d+ > \d+\)/, "")) ?? []), width]);
      if (shot && PICTURES.has(String(width))) await page.screenshot({ path: `${shot}/${label}-${width}.png` });
    }
    console.log(`${found.size ? "LOOK" : "ok  "} ${label}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    for (const [issue, at] of found) { bad++; console.log(`       ${issue}  at ${[...new Set(at)].join(", ")}`); }
  }
  bad += problems.length;
  console.log(`${bad} things to look at. Console errors: ${problems.length}`, problems.slice(0, 5));
} finally { await browser.close(); }
process.exitCode = bad ? 1 : 0;
