import { APP_NAME } from "../constants";

export interface Rendered { subject: string; html: string; text: string }
interface Line { text: string; note?: string; href?: string }
type Block = { p: string } | { quote: string } | { list: string; items: Line[]; more?: number };
interface Letter { subject: string; preview: string; heading: string; blocks: Block[]; button?: { label: string; href: string }; footer: string }

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ENTITIES[c]);
/** One line without control characters, cut to length. For subjects, names and titles. */
export const oneLine = (s: unknown, max = 120) => {
  const t = String(s ?? "").replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};
const clip = (s: unknown, max: number) => {
  const t = String(s ?? "").replace(/\r\n?/g, "\n").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};
/** Invitations reach people outside the team, so a name must not turn into a clickable address. */
const unlinked = (s: unknown, max: number) => oneLine(s, max).replace(/:\/\//g, " ").replace(/([.@])(?=\S)/g, "$1\u200b");

const FONT = "font-family:Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const p = (html: string, style = "") => `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#444444;${style}">${html}</p>`;
const lines = (s: string) => esc(s).replace(/\n/g, "<br>");

function blockHtml(b: Block): string {
  if ("p" in b) return p(lines(b.p));
  if ("quote" in b) return `<div style="margin:0 0 18px;padding:2px 0 2px 14px;border-left:3px solid #facc15;font-size:15px;line-height:24px;color:#1e1e1e">${lines(b.quote)}</div>`;
  const items = b.items.map((i) => {
    const text = i.href ? `<a href="${esc(i.href)}" style="color:#1e1e1e;text-decoration:underline">${lines(i.text)}</a>` : lines(i.text);
    return `<li style="margin:0 0 6px;font-size:15px;line-height:22px;color:#1e1e1e">${text}${i.note ? `<span style="color:#666666"> (${esc(i.note)})</span>` : ""}</li>`;
  }).join("");
  return `<h2 style="margin:22px 0 8px;font-size:16px;line-height:22px;font-weight:600;color:#1e1e1e">${esc(b.list)}</h2><ul style="margin:0 0 16px;padding:0 0 0 20px">${items}</ul>${b.more ? p(`And ${b.more} more in the app.`) : ""}`;
}
function blockText(b: Block): string {
  if ("p" in b) return b.p;
  if ("quote" in b) return b.quote.split("\n").map((l) => `> ${l}`).join("\n");
  return [`${b.list}:`, ...b.items.map((i) => `- ${i.text}${i.note ? ` (${i.note})` : ""}${i.href ? `\n  ${i.href}` : ""}`), ...(b.more ? [`And ${b.more} more in the app.`] : [])].join("\n");
}
/** The one place where HTML is put together, so everything that people typed passes through esc(). */
function render(m: Letter): Rendered {
  const button = m.button && `<p style="margin:24px 0 8px"><a href="${esc(m.button.href)}" style="display:inline-block;padding:11px 20px;border-radius:8px;background:#111111;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">${esc(m.button.label)}</a></p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(m.subject)}</title></head>
<body style="margin:0;padding:0;background:#f7f7f7;${FONT}">
<div style="display:none;max-height:0;overflow:hidden">${esc(m.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f7f7"><tr><td align="center" style="padding:28px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;text-align:left;${FONT}">
<tr><td style="background:#111111;border-bottom:3px solid #facc15;padding:14px 28px;color:#f5f5f5;font-size:15px;font-weight:600">${esc(APP_NAME)}</td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 14px;font-size:22px;line-height:28px;font-weight:650;color:#1e1e1e">${esc(m.heading)}</h1>
${m.blocks.map(blockHtml).join("\n")}${button ?? ""}</td></tr></table>
<p style="max-width:504px;margin:16px auto 0;font-size:12px;line-height:18px;color:#666666;text-align:left">${esc(m.footer)}</p>
</td></tr></table></body></html>`;
  const text = [m.heading, ...m.blocks.map(blockText), ...(m.button ? [`${m.button.label}: ${m.button.href}`] : []), `--\n${m.footer}`].join("\n\n");
  return { subject: oneLine(m.subject, 160), html, text };
}

export const inviteEmail = (d: { workspace: string; inviter: string; inviterEmail: string; to: string; url: string }) => {
  const [workspace, inviter] = [unlinked(d.workspace, 80), unlinked(d.inviter, 60)];
  return render({
    subject: `${inviter} invited you to ${workspace}`,
    preview: `Join ${workspace} on ${APP_NAME}.`,
    heading: `Join ${workspace}`,
    blocks: [
      { p: `${inviter} (${d.inviterEmail}) invited you to work together in ${workspace} on ${APP_NAME}: tasks, daily updates, chat and scheduled posts in one place.` },
      { p: `Sign in with Google as ${d.to}. The invitation only works for that address.` },
    ],
    button: { label: "Accept the invitation", href: d.url },
    footer: "You got this because someone entered your address. If you don’t know them, ignore this email and nothing happens.",
  });
};

const PREFS = (workspace: string) => `Sent by ${APP_NAME} for ${oneLine(workspace, 80)}. Choose which emails you get under Settings, Notifications.`;
export const notificationEmail = (kind: "assigned" | "mention", d: { workspace: string; actor: string; title: string; body: string; url: string }) => {
  const title = oneLine(d.title, 200);
  return render({
    subject: title, preview: `${oneLine(d.actor, 60)} in ${oneLine(d.workspace, 80)}`, heading: title,
    blocks: [
      { p: kind === "assigned" ? `${oneLine(d.actor, 60)} gave you this task in ${oneLine(d.workspace, 80)}.` : `${oneLine(d.actor, 60)} wrote in ${oneLine(d.workspace, 80)}:` },
      ...(d.body.trim() ? [{ quote: clip(d.body, 500) }] : []),
    ],
    button: { label: kind === "assigned" ? "Open the task" : "Read and reply", href: d.url }, footer: PREFS(d.workspace),
  });
};

export interface Digest {
  overdue: Line[];
  dueToday: Line[];
  blockers: Line[];
  needsUpdate: boolean;
}
export const digestEmail = (d: Digest & { workspace: string; dayLabel: string; baseUrl: string }) => {
  const list = (title: string, items: Line[], max = 15): Block[] =>
    items.length ? [{ list: title, items: items.slice(0, max).map((i) => ({ ...i, text: clip(i.text, 300) })), more: Math.max(0, items.length - max) || undefined }] : [];
  const counts = [d.overdue.length && `${d.overdue.length} overdue`, d.dueToday.length && `${d.dueToday.length} due today`, d.blockers.length && `${d.blockers.length} blocked`].filter(Boolean).join(", ");
  return render({
    subject: `${oneLine(d.workspace, 60)}, ${d.dayLabel}: ${counts || "time for your daily update"}`,
    preview: counts || "Your team hasn’t heard from you today.",
    heading: `Your ${d.dayLabel}`,
    blocks: [
      ...list("Overdue", d.overdue), ...list("Due today", d.dueToday), ...list("Teammates who are stuck", d.blockers, 10),
      ...(d.needsUpdate ? [{ p: "You haven’t posted your daily update yet. A few lines on what you finished, what is next and what is in the way are enough." }] : []),
    ],
    button: d.needsUpdate ? { label: "Post your update", href: `${d.baseUrl}/updates` } : { label: "Open your day", href: `${d.baseUrl}/today` },
    footer: PREFS(d.workspace),
  });
};

export const updateReminderEmail = (d: { workspace: string; name: string; dayLabel: string; url: string }) => render({
  subject: `${oneLine(d.workspace, 60)}: time for your daily update`,
  preview: `Your team hasn’t heard from you today, ${d.dayLabel}.`,
  heading: "Time for your daily update",
  blocks: [{ p: `Hi ${oneLine(d.name, 60)}, you haven’t posted your update for ${d.dayLabel} yet. A few lines on what you finished, what is next and what is in the way are enough.` }],
  button: { label: "Post your update", href: d.url },
  footer: PREFS(d.workspace),
});

interface PostMail { workspace: string; title: string; body: string; mediaUrl: string; url: string }
export const postDueEmail = (d: PostMail & { platforms: string[]; when: string; problem?: string }) => render({
  subject: d.problem ? `Not published: ${oneLine(d.title)}` : `Time to post: ${oneLine(d.title)}`,
  preview: d.problem ?? `Planned for ${d.when}.`,
  heading: oneLine(d.title, 200),
  blocks: [
    { p: d.problem ? `This post was planned for ${d.when}. ${d.problem}` : `Planned for ${d.when} on ${d.platforms.join(", ")}. ${APP_NAME} can’t post there for you: copy the text below, post it, then mark it as published in the planner.` },
    ...(d.body.trim() ? [{ quote: clip(d.body, 5000) }] : []),
    ...(d.mediaUrl ? [{ p: `Media: ${d.mediaUrl}` }] : []),
  ],
  button: { label: "Open the post", href: d.url },
  footer: `You own this post in ${oneLine(d.workspace, 80)}.`,
});
/** `channel` is null when it went to a private channel that the post's owner is not in. */
export const postPublishedEmail = (d: PostMail & { channel: string | null }) => render({
  subject: d.channel ? `Published in #${oneLine(d.channel, 60)}: ${oneLine(d.title)}` : `Published: ${oneLine(d.title)}`,
  preview: `Your scheduled post is live in ${d.channel ? `#${oneLine(d.channel, 60)}` : "a private channel"}.`,
  heading: oneLine(d.title, 200),
  blocks: [{ p: d.channel ? `Your scheduled post is now in #${oneLine(d.channel, 60)}, where the team can read and reply.` : "Your scheduled post is now in a private channel that you are not in." }],
  button: { label: d.channel ? "See it in the channel" : "Open the post", href: d.url },
  footer: `You own this post in ${oneLine(d.workspace, 80)}.`,
});
