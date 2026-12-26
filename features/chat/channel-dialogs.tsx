"use client";
import { useRef, useState, type ReactNode, type Ref } from "react";
import { Hash, Lock, Search } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button, ErrorNote, Field, Input, Switch } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/overlay";
import { attempt } from "@/components/ui/toast";
import { createChannel, setChannelMember, updateChannel } from "@/lib/data/chat";
import type { Channel, Member } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

const slug = (s: string) => s.trim().replace(/^#+/, "").trim().toLowerCase().replace(/\s+/g, "-");

function Finder({ value, onChange, label, ref }: { value: string; onChange: (v: string) => void; label: string; ref?: Ref<HTMLInputElement> }) {
  return (
    <label className="flex items-center gap-2 rounded-lg border border-line-strong px-2.5 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/25">
      <Search className="size-4 shrink-0 text-ink-3" aria-hidden />
      <input ref={ref} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder={label} className="h-9 w-full bg-transparent text-sm outline-none" />
    </label>
  );
}
const matches = (p: Pick<Member, "name" | "email">, q: string) => `${p.name} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase());
function PersonRow({ person, note, children }: { person: Pick<Member, "id" | "name" | "photoURL" | "title">; note?: string; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 py-1.5">
      <Avatar person={person} size="md" />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{person.name}</span>{(note || person.title) && <span className="block truncate text-xs text-ink-3">{note || person.title}</span>}</span>
      {children}
    </li>
  );
}

function ChannelForm({ channel, onSave, onClose, submitLabel, children }: { channel?: Channel; onSave: (name: string, topic: string) => Promise<unknown>; onClose: () => void; submitLabel: string; children?: ReactNode }) {
  const { channels } = useWorkspace();
  const [name, setName] = useState(channel?.name ?? "");
  const [topic, setTopic] = useState(channel?.topic ?? "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const clean = slug(name);
  const taken = !!clean && channels.some((c) => c.type === "channel" && c.id !== channel?.id && c.name === clean);
  const save = async () => {
    if (!clean || taken) return;
    setBusy(true);
    try { await onSave(clean, topic.trim()); } catch (e) { console.error(e); setFailed(true); setBusy(false); }
  };
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {failed && <ErrorNote>That did not save. Check your connection and try again.</ErrorNote>}
      <Field label="Name" error={taken ? `There is already a channel called #${clean}.` : null} hint={clean && clean !== name ? `Shown as #${clean}` : undefined}>
        {(p) => <Input {...p} data-autofocus maxLength={60} value={name} placeholder="social-media" onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Topic (optional)">{(p) => <Input {...p} maxLength={200} value={topic} placeholder="What people should talk about here" onChange={(e) => setTopic(e.target.value)} />}</Field>
      {children}
      <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={!clean || taken}>{submitLabel}</Button></div>
    </form>
  );
}
export function NewChannelDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { wid, uid, members } = useWorkspace();
  const [isPrivate, setPrivate] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const team = members.filter((m) => m.id !== uid);
  return (
    <Dialog title="New channel" onClose={onClose}>
      <ChannelForm submitLabel="Create channel" onClose={onClose} onSave={async (name, topic) => { const id = await createChannel(wid, { name, topic, private: isPrivate, memberIds: picked }); onClose(); onCreated(id); }}>
        <div className="flex items-start justify-between gap-4">
          <div><p className="text-[13px] font-medium text-ink-2">Private</p><p className="text-xs text-ink-3">{isPrivate ? "Only the people you add can find and read it." : "Anyone in the workspace can find, read and join it."} You can’t change this later.</p></div>
          <Switch label="Private channel" checked={isPrivate} onChange={setPrivate} />
        </div>
        {team.length > 0 && (
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Add people{picked.length ? ` (${picked.length} chosen)` : ""}</legend>
            {team.length > 6 && <Finder value={q} onChange={setQ} label="Find a teammate" />}
            <div className="mt-1 max-h-44 overflow-y-auto">
              {team.filter((m) => matches(m, q)).map((m) => (
                <label key={m.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-sm hover:bg-sunken">
                  <input type="checkbox" className="size-4 accent-brand" checked={picked.includes(m.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, m.id] : picked.filter((x) => x !== m.id))} /><Avatar person={m} />{m.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </ChannelForm>
    </Dialog>
  );
}
export function EditChannelDialog({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const { wid } = useWorkspace();
  return (
    <Dialog title="Edit channel" onClose={onClose}>
      <ChannelForm channel={channel} submitLabel="Save" onClose={onClose} onSave={async (name, topic) => { await updateChannel(wid, channel.id, { name, topic }); onClose(); }} />
    </Dialog>
  );
}

export function MembersDialog({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const { wid, uid, members, person, isAdmin } = useWorkspace();
  const [q, setQ] = useState("");
  const inside = channel.memberIds.map(person).filter((m) => matches(m, q)).sort((a, b) => a.name.localeCompare(b.name));
  const outside = members.filter((m) => !channel.memberIds.includes(m.id) && matches(m, q));
  const mayRemove = isAdmin || channel.createdBy === uid;
  const mayAdd = channel.memberIds.includes(uid);
  const finder = useRef<HTMLInputElement>(null);
  const set = (id: string, on: boolean) => {
    finder.current?.focus(); // the clicked button is about to disappear
    void attempt(setChannelMember(wid, channel.id, id, on));
  };
  return (
    <Dialog title={`Members of #${channel.name}`} onClose={onClose}>
      <Finder ref={finder} value={q} onChange={setQ} label="Find a teammate" />
      <div className="mt-3 max-h-[50vh] overflow-y-auto pr-1">
        <h3 className="text-[13px] font-medium text-ink-2">In this channel ({channel.memberIds.length})</h3>
        <ul>
          {inside.map((m) => (
            <PersonRow key={m.id} person={m} note={m.id === uid ? "You" : m.id === channel.createdBy ? "Created the channel" : undefined}>
              {mayRemove && m.id !== uid && <Button size="sm" variant="ghost" aria-label={`Remove ${m.name}`} onClick={() => set(m.id, false)}>Remove</Button>}
            </PersonRow>
          ))}
        </ul>
        {mayAdd && outside.length > 0 && (
          <>
            <h3 className="mt-3 text-[13px] font-medium text-ink-2">Not in this channel</h3>
            <ul>{outside.map((m) => <PersonRow key={m.id} person={m}><Button size="sm" aria-label={`Add ${m.name}`} onClick={() => set(m.id, true)}>Add</Button></PersonRow>)}</ul>
          </>
        )}
        {!inside.length && !outside.length && <p className="py-6 text-center text-sm text-ink-3">Nobody matches “{q}”.</p>}
      </div>
    </Dialog>
  );
}

export function BrowseDialog({ onClose, onOpen, onCreate }: { onClose: () => void; onOpen: (id: string) => void; onCreate: () => void }) {
  const { wid, uid, channels } = useWorkspace();
  const [q, setQ] = useState("");
  const found = channels.filter((c) => c.type === "channel" && `${c.name} ${c.topic}`.toLowerCase().includes(q.trim().toLowerCase()));
  const open = (id: string) => { onClose(); onOpen(id); };
  return (
    <Dialog title="Browse channels" width="max-w-lg" onClose={onClose} footer={<Button onClick={() => { onClose(); onCreate(); }}>New channel</Button>}>
      <Finder value={q} onChange={setQ} label="Find a channel" />
      <ul className="mt-2 max-h-[50vh] divide-y divide-line overflow-y-auto">
        {found.map((c) => {
          const joined = c.memberIds.includes(uid);
          const Icon = c.private ? Lock : Hash;
          return (
            <li key={c.id} className="flex items-center gap-3 py-2">
              <button type="button" onClick={() => open(c.id)} className="min-w-0 flex-1 rounded-lg px-1.5 py-1 text-left hover:bg-sunken">
                <span className="flex items-center gap-1.5 font-medium"><Icon className="size-4 shrink-0 text-ink-3" aria-hidden /><span className="truncate">{c.name}</span></span>
                <span className="block truncate text-xs text-ink-3">{c.memberIds.length} {c.memberIds.length === 1 ? "member" : "members"}{c.topic && `, ${c.topic}`}</span>
              </button>
              {joined ? <span className="px-2.5 text-[13px] text-ink-3">Joined</span>
                : <Button size="sm" aria-label={`Join ${c.name}`} onClick={() => { void attempt(setChannelMember(wid, c.id, uid, true)); open(c.id); }}>Join</Button>}
            </li>
          );
        })}
      </ul>
      {!found.length && <p className="py-6 text-center text-sm text-ink-3">{q ? `No channel matches “${q}”.` : "There are no channels yet. Create the first one."}</p>}
    </Dialog>
  );
}

export function NewMessageDialog({ onClose, onPick }: { onClose: () => void; onPick: (uid: string) => void }) {
  const { uid, members } = useWorkspace();
  const [q, setQ] = useState("");
  const team = members.filter((m) => m.id !== uid);
  const found = team.filter((m) => matches(m, q));
  return (
    <Dialog title="New message" onClose={onClose}>
      {team.length ? (
        <>
          <Finder value={q} onChange={setQ} label="Find a teammate" />
          <ul className="mt-2 max-h-[50vh] overflow-y-auto">
            {found.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => { onClose(); onPick(m.id); }} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-sunken">
                  <Avatar person={m} size="md" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{m.name}</span><span className="block truncate text-xs text-ink-3">{m.title || m.email}</span></span>
                </button>
              </li>
            ))}
          </ul>
          {!found.length && <p className="py-6 text-center text-sm text-ink-3">Nobody matches “{q}”.</p>}
        </>
      ) : <p className="text-sm text-ink-2">You’re the only person here so far. Once teammates join the workspace, you can message them from this list.</p>}
    </Dialog>
  );
}
