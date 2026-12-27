"use client";
import { useState } from "react";
import { collection, deleteDoc } from "firebase/firestore";
import { BellOff, BellRing, MonitorSmartphone, Send, Trash2 } from "lucide-react";
import { Button, ErrorNote, Field, IconButton, Input, Select, Switch } from "@/components/ui/controls";
import { attempt, toast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/cn";
import { callApi } from "@/lib/data/core";
import { savePrefs } from "@/lib/data/workspaces";
import { dayLabel, toDay } from "@/lib/dates";
import { db, usingEmulators } from "@/lib/firebase";
import { useLiveQuery } from "@/lib/live";
import { deviceId, deviceRef, showLocal, turnOffPush, turnOnPush, usePush } from "@/lib/push/client";
import { readPrefs } from "@/lib/push/rules";
import type { Device, UserPrefs } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { TeamReminder } from "./reminder-settings";
import { Section, Setting } from "./section";

type Keys<V> = { [K in keyof UserPrefs]: UserPrefs[K] extends V ? K : never }[keyof UserPrefs];
const KINDS: { id: Keys<boolean>; title: string; note?: string }[] = [
  { id: "pushAssigned", title: "Assigned tasks" },
  { id: "pushMentions", title: "Mentions", note: "In a chat or a task comment." },
  { id: "pushComments", title: "Comments", note: "On tasks you created or are assigned to." },
  { id: "pushUpdates", title: "Daily updates", note: "When a teammate shares today’s update." },
  { id: "pushReminder", title: "Update reminder", note: "At the team’s time, when you haven’t posted your daily update." },
  { id: "pushPosts", title: "Posts", note: "When a post is published, given to you or due." },
  { id: "pushDue", title: "Due tasks", note: "On the day they are due." },
];
const EMAILS: { id: Keys<boolean>; title: string; note: string }[] = [
  { id: "emailAssigned", title: "A task is assigned to me", note: "Sent right away." },
  { id: "emailMentions", title: "Someone mentions me", note: "In a chat or a task comment. Sent right away." },
  { id: "emailReminder", title: "Update reminder", note: "At the team’s time, when you haven’t posted your daily update." },
  { id: "emailDigest", title: "Daily digest", note: "Overdue and due tasks, and teammates who are stuck." },
];

export function NotificationsTab() {
  const { profile } = useAuth();
  const prefs = readPrefs(profile?.prefs);
  const save = (patch: Partial<UserPrefs>) => void attempt(savePrefs({ ...prefs, ...patch }));
  return (
    <>
      <TeamReminder />
      <ThisBrowser />
      <Section title="Tell me about" intro="For every browser where you turned notifications on, in all your workspaces. Everything except chat messages also stays in your inbox.">
        <div className="divide-y divide-line">
          {KINDS.map((x) => <Setting key={x.id} title={x.title} note={x.note} control={<Switch label={`Notify me: ${x.title}`} checked={prefs[x.id]} disabled={!profile} onChange={(on) => save({ [x.id]: on })} />} />)}
          <Setting title="Chat" note="Direct messages include replies to you. “Off” also silences mentions in chat." control={
            <Select aria-label="Notify me: Chat" size="sm" className="max-w-44" value={prefs.pushChat} disabled={!profile} onChange={(e) => save({ pushChat: e.target.value as UserPrefs["pushChat"] })}>
              <option value="all">All messages</option>
              <option value="direct">Direct messages and mentions</option>
              <option value="off">Off</option>
            </Select>} />
        </div>
      </Section>
      <Quiet prefs={prefs} ready={!!profile} save={save} />
      <Devices />
      <Section title="Emails" intro="These apply to all your workspaces. If you own a scheduled post, you always get an email when it is due.">
        <div className="divide-y divide-line">
          {EMAILS.map((x) => <Setting key={x.id} title={x.title} note={x.note} control={<Switch label={`Email me: ${x.title}`} checked={prefs[x.id]} disabled={!profile} onChange={(on) => save({ [x.id]: on })} />} />)}
        </div>
      </Section>
    </>
  );
}

function ThisBrowser() {
  const { uid, wid } = useWorkspace();
  const push = usePush();
  const [testing, setTesting] = useState(false);
  const blocked = push.support === "ok" && push.permission === "denied";
  const status = push.support === "loading" ? { title: "Checking this browser", text: "" }
    : push.support === "insecure" ? { title: "Not available on this address", text: "Browsers only allow notifications on a secure address that starts with https. On the computer that runs the app, http://localhost works too." }
    : push.support === "install" ? { title: "Add the app to your Home Screen first", text: "On an iPhone or iPad, tap Share in Safari, then Add to Home Screen. Open GM Updates from the new icon and come back to this page." }
    : push.support === "none" ? { title: "This browser can’t show notifications", text: "Use a current version of Chrome, Edge, Firefox or Safari." }
    : blocked ? { title: "Blocked by this browser", text: "Click the icon at the left of the web address, open the site settings, and change Notifications to Allow. Then reload this page." }
    : !push.on ? { title: "Off in this browser", text: "Turn them on to hear about updates, posts and messages while you do something else." }
    : push.via === "push" ? { title: "On in this browser", text: "They also arrive when the app is closed, as long as the browser is running." }
    : push.via === "tab" ? { title: "On while the app is open", text: "You are notified as long as GM Updates is open in a tab. Chat messages only count when they mention you or answer you." }
    : { title: "Turning on", text: "" };

  const turnOn = async () => {
    const answer = await attempt(turnOnPush(uid), "Notifications could not be turned on. Reload the page and try again.");
    if (answer === "granted") toast("Notifications are on");
  };
  const turnOff = async () => { if (await attempt(turnOffPush(uid).then(() => true), "They are off here, but the server was not told. It stops sending on its own.")) toast("Notifications are off in this browser"); };
  const test = async () => {
    setTesting(true);
    // The error from the server says what to fix, so it is shown as it is.
    const failure = await (async () => {
      if (push.via === "push" || usingEmulators) await callApi("/api/push/test", { deviceId: deviceId(), workspaceId: wid });
      if (push.via === "tab") await showLocal({ title: "Notifications work", body: "This is what a notification from GM Updates looks like.", url: `/w/${wid}/inbox`, tag: `test-${Date.now()}` });
    })().then(() => null, (e: unknown) => (e instanceof Error ? e.message : "The test was not sent."));
    setTesting(false);
    toast(failure ?? "Test sent. Nothing there? Check that Windows and your browser allow notifications.", failure ? { tone: "error" } : {});
  };
  const Icon = push.on ? BellRing : BellOff;
  return (
    <Section title="This browser">
      <div role="status" className="flex items-start gap-3">
        <span className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-full", push.on ? "bg-sun-soft text-sun-ink" : "bg-sunken text-ink-3")}><Icon className="size-4" aria-hidden /></span>
        <div className="min-w-0"><p className="font-medium">{status.title}</p>{status.text && <p className="max-w-prose text-[13px] text-ink-2">{status.text}</p>}</div>
      </div>
      {push.on && push.problem && <div className="mt-3"><ErrorNote>{push.problem}</ErrorNote></div>}
      {push.support === "ok" && !blocked && (
        <div className="mt-4 flex flex-wrap gap-2">
          {push.on ? <>
            <Button icon={Send} busy={testing} disabled={!push.via} onClick={test}>Send a test notification</Button>
            <Button variant="ghost" busy={push.busy} onClick={turnOff}>Turn off</Button>
          </> : <Button variant="primary" busy={push.busy} onClick={turnOn}>Turn on</Button>}
        </div>
      )}
    </Section>
  );
}

function Quiet({ prefs, ready, save }: { prefs: UserPrefs; ready: boolean; save: (p: Partial<UserPrefs>) => void }) {
  const [same, setSame] = useState(false);
  const q = prefs.quiet;
  const put = (patch: { from?: string; to?: string }) => {
    const next = { from: "22:00", to: "07:00", ...q, ...patch, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
    if (!next.from || !next.to || next.from === next.to) return setSame(next.from === next.to);
    setSame(false);
    if (next.from !== q?.from || next.to !== q?.to || next.timezone !== q?.timezone) save({ quiet: next });
  };
  return (
    <Section title="Quiet hours" intro="Nothing pops up during these hours. New items wait in your inbox.">
      <Setting title="Use quiet hours" note={q ? `Times are in ${q.timezone.replaceAll("_", " ")}.` : undefined} control={<Switch label="Use quiet hours" checked={!!q} disabled={!ready} onChange={(on) => (on ? put({}) : (setSame(false), save({ quiet: null })))} />} />
      {q && (
        <div className="mt-1 grid max-w-xs grid-cols-2 gap-4">
          <Field label="From" error={same ? "Choose two different times." : null}>{(p) => <Input {...p} key={q.from} type="time" defaultValue={q.from} onBlur={(e) => put({ from: e.target.value })} />}</Field>
          <Field label="To">{(p) => <Input {...p} key={q.to} type="time" defaultValue={q.to} onBlur={(e) => put({ to: e.target.value })} />}</Field>
        </div>
      )}
    </Section>
  );
}

function Devices() {
  const { uid } = useWorkspace();
  const push = usePush();
  const { data, loading, error } = useLiveQuery<Device>(`devices/${uid}`, () => collection(db, "users", uid, "devices"));
  const here = push.support === "loading" ? "" : deviceId();
  const list = [...data].sort((a, b) => Number(b.id === here) - Number(a.id === here) || b.lastSeenAt - a.lastSeenAt);
  const remove = async (d: Device) => {
    if (await attempt((d.id === here ? turnOffPush(uid) : deleteDoc(deviceRef(uid, d.id))).then(() => true))) toast(`${d.label} gets no more notifications`);
  };
  return (
    <Section title="My devices" intro="Browsers that get your notifications even when the app is closed.">
      {error ? <ErrorNote>Your devices could not be loaded. If this is a new setup, publish the access rules (step 4 in the README).</ErrorNote>
        : list.length ? (
          <ul className="divide-y divide-line">
            {list.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-2.5">
                <MonitorSmartphone className="size-4 shrink-0 text-ink-3" aria-hidden />
                <div className="min-w-0 flex-1"><p className="font-medium break-words">{d.label}{d.id === here && <span className="font-normal text-ink-3"> (this browser)</span>}</p><p className="text-[13px] text-ink-3">Last used: {dayLabel(toDay(d.lastSeenAt))}</p></div>
                <IconButton icon={Trash2} label={`Remove ${d.label}`} onClick={() => remove(d)} />
              </li>
            ))}
          </ul>
        ) : !loading && <p className="text-[13px] text-ink-3">None yet.</p>}
    </Section>
  );
}
