"use client";
import { useState, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button, Field, Input, Switch, Tabs } from "@/components/ui/controls";
import { attempt, toast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth-context";
import { savePrefs, updateMyMember } from "@/lib/data/workspaces";
import { DEFAULT_PREFS, type UserPrefs } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";
import { Section, Setting } from "./section";

const PREFS: { id: keyof UserPrefs; title: string; note: string }[] = [
  { id: "emailAssigned", title: "A task is assigned to me", note: "Sent right away." },
  { id: "emailMentions", title: "Someone mentions me", note: "In a chat or a task comment. Sent right away." },
  { id: "emailDigest", title: "Daily digest", note: "Overdue and due tasks, teammates who are stuck, and a nudge for your update." },
];
type Theme = "light" | "dark" | "system";
const stored = (): Theme => {
  try { return (localStorage.getItem("gm-theme") as Theme | null) ?? "system"; } catch { return "system"; }
};
const watch = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => o.disconnect();
};
function setTheme(t: Theme) {
  try { if (t === "system") localStorage.removeItem("gm-theme"); else localStorage.setItem("gm-theme", t); } catch { /* private mode: the choice lasts for this visit */ }
  document.documentElement.dataset.theme = t === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : t;
}

export function ProfileTab() {
  const { wid, uid, person, workspace } = useWorkspace();
  const { profile } = useAuth();
  const me = person(uid);
  const [draft, setDraft] = useState<{ name?: string; title?: string }>({});
  const [busy, setBusy] = useState(false);
  const theme = useSyncExternalStore(watch, stored, () => "system" as Theme);
  const name = draft.name ?? me.name;
  const title = draft.title ?? me.title;
  const dirty = name.trim() !== me.name || title.trim() !== me.title;
  const prefs = { ...DEFAULT_PREFS, ...profile?.prefs };

  const save = async () => {
    setBusy(true);
    const ok = await attempt(updateMyMember(wid, { name: name.trim(), title: title.trim() }).then(() => true));
    setBusy(false);
    if (ok) { setDraft({}); toast("Profile saved"); }
  };
  return (
    <>
      <Section title="Your profile" intro={`How teammates see you in ${workspace.name}.`}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim() && dirty) void save(); }}>
          <div className="flex items-center gap-3"><Avatar person={me} size="lg" /><p className="min-w-0 text-[13px] text-ink-3">Signed in as <span className="break-all text-ink-2">{me.email}</span>. Your photo comes from your Google account.</p></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" error={name.trim() ? null : "Enter a name."}>{(p) => <Input {...p} value={name} maxLength={60} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}</Field>
            <Field label="Job title">{(p) => <Input {...p} value={title} maxLength={60} placeholder="Designer" onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}</Field>
          </div>
          <Button type="submit" variant="primary" busy={busy} disabled={!dirty || !name.trim()}>Save profile</Button>
        </form>
      </Section>
      <Section title="Emails" intro="These apply to all your workspaces. Everything also appears in your inbox here. If you own a scheduled post, you always get an email when it is due.">
        <div className="divide-y divide-line">
          {PREFS.map((x) => <Setting key={x.id} title={x.title} note={x.note} control={<Switch label={`Email me: ${x.title}`} checked={prefs[x.id]} disabled={!profile} onChange={(on) => void attempt(savePrefs({ ...prefs, [x.id]: on }))} />} />)}
        </div>
      </Section>
      <Section title="Theme" intro="Saved on this device.">
        <div className="w-fit"><Tabs<Theme> label="Theme" value={theme} onChange={setTheme} items={[{ id: "light", label: "Light", icon: Sun }, { id: "dark", label: "Dark", icon: Moon }, { id: "system", label: "Same as device", icon: Monitor }]} /></div>
      </Section>
    </>
  );
}
