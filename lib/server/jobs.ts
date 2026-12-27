import { FieldValue, type DocumentReference, type Firestore, type QuerySnapshot } from "firebase-admin/firestore";
import { runDueAutomations } from "../automation/server";
import { APP_NAME, PLATFORMS } from "../constants";
import { fromDay, localTime, shiftDay } from "../dates";
import { postMessageText } from "../post-text";
import { readPrefs } from "../push/rules";
import { DEFAULT_PREFS, type Channel, type DailyUpdate, type Member, type Notification, type Post, type Space, type Task, type TaskList, type Workspace } from "../types";
import { format } from "date-fns";
import { verifiedAddresses } from "./admin";
import { digestDue, digestFor, openTasks } from "./digest";
import { appUrl, emailReady, sendEmail, type Email } from "./email";
import { ApiError } from "./errors";
import { pushFromJob, pushNotifications } from "./push";
import { digestEmail, oneLine, postDueEmail, postPublishedEmail, updateReminderEmail } from "./templates";
import { reminderDue, reminderKey } from "../update-reminder";

const DAY = 86_400_000;
const LEASE = 5 * 60_000;
const MAX_ATTEMPTS = 3;
/** Posts that were missed for longer than this stay in the planner instead of going out as a surprise. */
const LOOK_BACK = 7 * DAY;

export interface JobCounts { published: number; reminded: number; digests: number; updateReminders: number; dueNotices: number; automations: number; emails: number; emailsFailed: number; errors: number; ms: number }

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const rows = <T>(s: QuerySnapshot) => s.docs.map((d) => ({ ...d.data(), id: d.id }) as T);

/** Scheduled work. Safe to run twice or at the same time: every step is claimed in a transaction first. */
export async function runJobs(db: Firestore, now: number, onlyWorkspace?: string, { automations = true } = {}): Promise<JobCounts> {
  const c: JobCounts = { published: 0, reminded: 0, digests: 0, updateReminders: 0, dueNotices: 0, automations: 0, emails: 0, emailsFailed: 0, errors: 0, ms: 0 };
  const start = Date.now();
  const failed: string[] = [];
  for (const [name, job] of [["posts", duePosts], ["update reminders", updateReminders], ["digests", digests], ["automations", dueAutomations]] as const) {
    if (name === "automations" && !automations) continue;
    try { await job(db, now, c, onlyWorkspace); } catch (e) {
      c.errors++;
      failed.push(name);
      console.error(`[jobs] ${name} stopped: ${why(e)}`);
    }
  }
  if (failed.length) throw new ApiError(500, `Could not finish: ${failed.join(" and ")}. The server log has the reason. If it mentions an index, publish the Firestore indexes.`);
  return { ...c, ms: Date.now() - start };
}

/** Due dates change by the day, so looking every ten minutes is plenty and keeps the number of reads small. */
const AUTOMATIONS_EVERY = 10 * 60_000;
let automationsAt = 0;
async function dueAutomations(db: Firestore, now: number, c: JobCounts, only?: string) {
  if (!only) {
    if (now - automationsAt < AUTOMATIONS_EVERY) return;
    automationsAt = now;
  }
  const ran = await runDueAutomations(db, now, only);
  c.automations += ran.automations;
  c.errors += ran.errors;
}

async function deliver(c: JobCounts, mail: Email): Promise<boolean> {
  try {
    await sendEmail(mail);
    c.emails++;
    return true;
  } catch (e) {
    c.emailsFailed++;
    console.error(`[jobs] email not sent: ${why(e)}`);
    return false;
  }
}

async function duePosts(db: Firestore, now: number, c: JobCounts, only?: string) {
  const due = await db.collectionGroup("posts").where("status", "==", "scheduled").where("scheduledAt", "<=", now).where("scheduledAt", ">", now - LOOK_BACK).orderBy("scheduledAt").get();
  for (const d of due.docs) {
    const wsRef = d.ref.parent.parent;
    if (!wsRef || (only && wsRef.id !== only)) continue;
    const { remindedAt, scheduledAt } = d.data() as Post;
    if (remindedAt && remindedAt >= scheduledAt!) continue;
    try { await handlePost(db, wsRef, d.ref, now, c); } catch (e) {
      c.errors++;
      console.error(`[jobs] post ${d.id} failed: ${why(e)}`);
    }
  }
}

async function handlePost(db: Firestore, wsRef: DocumentReference, postRef: DocumentReference, now: number, c: JobCounts) {
  const done = await db.runTransaction(async (tx) => {
    const [wsSnap, postSnap] = await tx.getAll(wsRef, postRef);
    const ws = wsSnap.data() as Workspace | undefined;
    const post = { ...postSnap.data(), id: postSnap.id } as Post & { updatedBy?: string };
    if (!ws || !postSnap.exists || post.status !== "scheduled" || !post.scheduledAt || post.scheduledAt > now) return null;
    if (post.remindedAt && post.remindedAt >= post.scheduledAt) return null;
    const people = [post.ownerId, post.createdBy].filter((id) => ws.memberIds.includes(id));
    const owner = people[0] ?? ws.ownerId;
    const notes: string[] = [];
    const note = (title: string, body: string, href: string, to = owner, from = owner) => {
      const r = wsRef.collection("notifications").doc();
      notes.push(r.id);
      tx.set(r, { recipientId: to, actorId: from, kind: "post", title: oneLine(title, 200), body, href, read: false, createdAt: FieldValue.serverTimestamp() });
    };

    let problem: string | undefined;
    if (post.platforms.length === 1 && post.platforms[0] === "team") {
      // A slash would point at some other document, such as a message in a channel.
      const channelRef = post.channelId && !post.channelId.includes("/") ? wsRef.collection("channels").doc(post.channelId) : null;
      const channel = channelRef && ((await tx.get(channelRef)).data() as Channel | undefined);
      // The rules guarantee who changed a post last. Publishing in the owner's name would let anyone write as a teammate.
      const author = post.updatedBy ?? post.createdBy;
      const allowed = channel && ws.memberIds.includes(author) && (!channel.private || channel.memberIds.includes(author));
      if (channelRef && channel && allowed) {
        tx.update(postRef, { status: "published", publishedAt: now, updatedAt: FieldValue.serverTimestamp() });
        tx.set(channelRef.collection("messages").doc(), {
          authorId: author, text: postMessageText(post), mentions: [], reactions: {}, replyCount: 0, lastReplyAt: null, postId: post.id, createdAt: FieldValue.serverTimestamp(), editedAt: null,
        });
        tx.update(channelRef, { lastMessageAt: FieldValue.serverTimestamp(), lastMessageBy: author });
        // The post's owner may not be in a private channel, and must not learn its name.
        const seen = !channel.private || channel.memberIds.includes(owner);
        note(`Published: ${post.title}`, seen ? `Your scheduled post is now in #${channel.name}.` : "Your scheduled post is now in a private channel.", seen ? `chat/${post.channelId}` : `planner?post=${post.id}`);
        // The rest of the team, or of the private channel it went to.
        (channel.private ? channel.memberIds : ws.memberIds).filter((id) => ws.memberIds.includes(id) && id !== owner && id !== author)
          .forEach((id) => note(`Post published: ${post.title}`, "", `planner?post=${post.id}`, id, author));
        return { kind: "published" as const, ws, post, owner, notes, channel: seen ? channel.name : null };
      }
      problem = !channel ? "It has no team channel to go to. Choose one and set a new time." : "The person who changed it last can’t post in that channel. Choose another one and set a new time.";
    } else if (!post.platforms.length) {
      problem = "No platform is chosen for it. Choose one and set a new time.";
    }
    tx.update(postRef, { remindedAt: now });
    note(problem ? `Not published: ${post.title}` : `Time to post: ${post.title}`, problem ?? `Planned for ${labels(post).join(", ")}. Post it there, then mark it as published.`, `planner?post=${post.id}`);
    return { kind: "reminded" as const, ws, post, owner, notes, problem };
  });
  if (!done) return;
  c[done.kind]++;
  await pushFromJob(db, wsRef.id, done, now);
  if (!emailReady()) return;

  const to = (await verifiedAddresses([done.owner])).get(done.owner);
  if (!to) return;
  const { ws, post } = done;
  const base = `${appUrl()}/w/${wsRef.id}`;
  const mail = { workspace: ws.name, title: post.title, body: post.body, mediaUrl: post.mediaUrl };
  const key = `post-${done.kind}/${wsRef.id}-${post.id}-${post.scheduledAt}`;
  await deliver(c, done.kind === "published"
    ? { to, key, ...postPublishedEmail({ ...mail, channel: done.channel, url: done.channel ? `${base}/chat/${post.channelId}` : `${base}/planner?post=${post.id}` }) }
    : { to, key, ...postDueEmail({ ...mail, platforms: labels(post), when: whenLabel(post.scheduledAt!, ws.timezone), problem: done.problem, url: `${base}/planner?post=${post.id}` }) });
}
const labels = (p: Post) => p.platforms.map((id) => PLATFORMS.find((x) => x.id === id)?.label ?? id);
function whenLabel(ms: number, timeZone: string) {
  const f = (tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(ms);
  try { return f(timeZone); } catch { return `${f("UTC")} UTC`; }
}

async function digests(db: Firestore, now: number, c: JobCounts, only?: string) {
  const all = await db.collection("workspaces").where("digestEnabled", "==", true).get();
  for (const d of all.docs) {
    if (only && d.id !== only) continue;
    try {
      const ws = { ...d.data(), id: d.id } as Workspace & { lastDigestDay?: string };
      const day = digestDue(ws, now);
      if (day) await digestWorkspace(db, ws, d.ref, day, now, c);
    } catch (e) {
      c.errors++;
      console.error(`[jobs] digest for ${d.id} failed: ${why(e)}`);
    }
  }
}

interface Run { claimedAt: number; attempts: number; finished: boolean; sent: string[] }
/** One run at a time. If it dies or an email fails, a later run carries on with the people still missing. */
const claim = (db: Firestore, runRef: DocumentReference, now: number) => db.runTransaction(async (tx) => {
  const r = (await tx.get(runRef)).data() as Run | undefined;
  if (r?.finished || (r && now - r.claimedAt < LEASE)) return null;
  const next: Run = { claimedAt: now, attempts: (r?.attempts ?? 0) + 1, finished: false, sent: r?.sent ?? [] };
  tx.set(runRef, next);
  return next;
});
/** Puts an item in someone's inbox. The fixed id makes a second run a no-op. */
const noteOnce = (wsRef: DocumentReference, id: string, n: Pick<Notification, "recipientId" | "kind" | "title" | "body" | "href">) =>
  wsRef.collection("notifications").doc(id).create({ ...n, actorId: n.recipientId, read: false, createdAt: FieldValue.serverTimestamp() })
    .then(() => true, (e: { code?: number }) => { if (e.code === 6) return false; throw e; });

const REMINDER = { kind: "reminder", title: "Time for your daily update", body: "Share what you finished, what is next and anything in the way.", href: "updates" } as const;
const reminderMail = (ws: Workspace, name: string | undefined, day: string) =>
  updateReminderEmail({ workspace: ws.name, name: name ?? "there", dayLabel: format(fromDay(day), "EEEE, d MMMM"), url: `${appUrl()}/w/${ws.id}/updates` });

/** The same reminder for one person, whether or not they posted. A text says why a way did not work. */
export async function testReminder(db: Firestore, ws: Workspace, uid: string, now: number): Promise<{ email: string | null; notification: string | null }> {
  const wsRef = db.doc(`workspaces/${ws.id}`);
  const id = `reminder_test_${uid}_${now}`;
  await noteOnce(wsRef, id, { recipientId: uid, ...REMINDER });
  const [result] = await pushNotifications(db, ws.id, [id], { now });
  const notification = result === "sent" ? null
    : result === "no-device" ? "Notifications are off in your browsers. Turn them on below."
    : result === "turned-off" ? "You turned off “Update reminder” notifications below."
    : result === "quiet" ? "These are your quiet hours, so it only went to your inbox."
    : "The notification could not be sent. Turn notifications off and on again below.";
  const mail = async () => {
    const [to, member] = await Promise.all([verifiedAddresses([uid]).then((m) => m.get(uid)), wsRef.collection("members").doc(uid).get()]);
    if (!to) return "Your account has no confirmed email address.";
    await sendEmail({ to, key: `reminder-test/${ws.id}-${uid}-${now}`, ...reminderMail(ws, (member.data() as Member | undefined)?.name, localTime(now, ws.timezone).day) });
    return null;
  };
  const email = await mail().catch((e: unknown) => { if (e instanceof ApiError) return e.message; throw e; });
  return { email, notification };
}

async function updateReminders(db: Firestore, now: number, c: JobCounts, only?: string) {
  const all = await db.collection("workspaces").where("updateReminder.enabled", "==", true).get();
  for (const d of all.docs) {
    if (only && d.id !== only) continue;
    try {
      const ws = { ...d.data(), id: d.id } as Workspace;
      const day = reminderDue(ws, now);
      if (day) await remindWorkspace(db, ws, d.ref, day, now, c);
    } catch (e) {
      c.errors++;
      console.error(`[jobs] update reminder for ${d.id} failed: ${why(e)}`);
    }
  }
}

/** Tells everyone who has not posted today's update: in the inbox, in their browsers and by email. */
async function remindWorkspace(db: Firestore, ws: Workspace, wsRef: DocumentReference, day: string, now: number, c: JobCounts) {
  const key = reminderKey(day, ws.updateReminder!.time);
  const runRef = wsRef.collection("jobRuns").doc(`reminder_${key}`);
  const run = await claim(db, runRef, now);
  if (!run) return;
  const [members, updates] = await Promise.all([
    wsRef.collection("members").get().then((s) => rows<Member>(s)),
    wsRef.collection("updates").where("day", "==", day).get().then((s) => rows<DailyUpdate>(s)),
  ]);
  const missing = ws.memberIds.filter((id) => !updates.some((u) => u.authorId === id));
  const notes: string[] = [];
  for (const uid of missing) {
    const id = `reminder_${key}_${uid}`;
    if (await noteOnce(wsRef, id, { recipientId: uid, ...REMINDER })) { c.updateReminders++; notes.push(id); }
  }
  await pushFromJob(db, ws.id, { notes }, now);

  let unsent = 0;
  if (emailReady()) {
    const waiting = missing.filter((id) => !run.sent.includes(id));
    const [addresses, profiles] = await Promise.all([verifiedAddresses(waiting), waiting.length ? db.getAll(...waiting.map((id) => db.doc(`users/${id}`))) : []]);
    const names = new Map(members.map((m) => [m.id, m.name]));
    for (const [i, uid] of waiting.entries()) {
      const to = addresses.get(uid);
      if (!to || !readPrefs(profiles[i]?.data()?.prefs).emailReminder) continue;
      const ok = await deliver(c, {
        to, key: `reminder/${ws.id}-${uid}-${key}`,
        ...reminderMail(ws, names.get(uid), day),
      });
      if (ok) await runRef.update({ sent: FieldValue.arrayUnion(uid) }); else unsent++;
    }
  } else console.warn(`[jobs] ${APP_NAME} update reminders were not emailed: email is not set up`);

  if (unsent && run.attempts < MAX_ATTEMPTS) return; // retried once the lease runs out
  const b = db.batch();
  b.update(runRef, { finished: true });
  b.update(wsRef, { lastUpdateReminder: key, lastUpdateReminderCount: missing.length });
  await b.commit();
}

async function digestWorkspace(db: Firestore, ws: Workspace, wsRef: DocumentReference, day: string, now: number, c: JobCounts) {
  const runRef = wsRef.collection("jobRuns").doc(`digest_${day}`);
  const run = await claim(db, runRef, now);
  if (!run) return;
  const get = async <T>(name: string) => rows<T>(await wsRef.collection(name).get());
  const [members, spaces, lists, tasks, updates] = await Promise.all([
    get<Member>("members"), get<Space>("spaces"), get<TaskList>("lists"),
    wsRef.collection("tasks").where("completedAt", "==", null).get().then((s) => rows<Task>(s)),
    wsRef.collection("updates").where("day", "in", [day, shiftDay(day, -1)]).get().then((s) => rows<DailyUpdate>(s)),
  ]);

  const due = openTasks(tasks, spaces).filter((t) => t.dueDate === day)
    .flatMap((t) => t.assigneeIds.filter((id) => ws.memberIds.includes(id)).map((uid) => ({ t, uid })));
  const notes: string[] = [];
  for (const { t, uid } of due) {
    const id = `due_${day}_${t.id}_${uid}`;
    if (await noteOnce(wsRef, id, { recipientId: uid, kind: "due", title: oneLine(`Due today: ${t.title}`, 200), body: "", href: `l/${t.listId}?task=${t.id}` })) { c.dueNotices++; notes.push(id); }
  }
  await pushFromJob(db, ws.id, { notes }, now);

  let missing = 0;
  if (emailReady()) {
    const waiting = ws.memberIds.filter((id) => !run.sent.includes(id));
    const [addresses, profiles] = await Promise.all([verifiedAddresses(waiting), waiting.length ? db.getAll(...waiting.map((id) => db.doc(`users/${id}`))) : []]);
    const names = new Map(members.map((m) => [m.id, m.name]));
    const baseUrl = `${appUrl()}/w/${ws.id}`;
    for (const [i, uid] of waiting.entries()) {
      const to = addresses.get(uid);
      if (!to || !{ ...DEFAULT_PREFS, ...profiles[i]?.data()?.prefs }.emailDigest) continue;
      const found = digestFor(uid, { day, weekend: localTime(now, ws.timezone).weekend, baseUrl, memberIds: ws.memberIds, name: (id) => oneLine(names.get(id) ?? "A teammate", 60), tasks, spaces, lists, updates, reminded: ws.updateReminder?.enabled });
      if (!found) continue;
      const ok = await deliver(c, {
        to, key: `digest/${ws.id}-${uid}-${day}`,
        ...digestEmail({ ...found, workspace: ws.name, dayLabel: format(fromDay(day), "EEEE, d MMMM"), baseUrl }),
      });
      if (ok) { c.digests++; await runRef.update({ sent: FieldValue.arrayUnion(uid) }); } else missing++;
    }
  } else console.warn(`[jobs] ${APP_NAME} digest emails skipped: email is not set up`);

  if (missing && run.attempts < MAX_ATTEMPTS) return; // the lease runs out in a few minutes, then the rest is retried
  const b = db.batch();
  b.update(runRef, { finished: true });
  b.update(wsRef, { lastDigestDay: day });
  await b.commit();
}
