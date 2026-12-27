"use client";
import { useState } from "react";
import { format, subMonths } from "date-fns";
import { Button, ErrorNote, Field, Input } from "@/components/ui/controls";
import { toast } from "@/components/ui/toast";
import { CLEAR_KINDS, type ClearCounts, type ClearKind } from "@/lib/clear-kinds";
import { clearOldData, countOldData } from "@/lib/data/workspaces";
import { fromDay, isDay, toDay, todayIn } from "@/lib/dates";
import { useWorkspace } from "@/lib/workspace-context";
import { Section } from "./section";

const AGES = [{ months: 1, label: "Older than 1 month" }, { months: 3, label: "Older than 3 months" }, { months: 6, label: "Older than 6 months" }, { months: 12, label: "Older than 1 year" }];
const sum = (c: ClearCounts) => Object.values(c).reduce((a, b) => a + b, 0);
const items = (n: number) => (n === 1 ? "1 item" : `${n.toLocaleString("en")} items`);
const long = (d: string) => (isDay(d) ? format(fromDay(d), "d MMM yyyy") : "");

/** Deletes old items by date. Nothing goes before its owner has seen how many there are and typed DELETE. */
export function ClearData() {
  const { wid, workspace } = useWorkspace();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [kinds, setKinds] = useState<ClearKind[]>([]);
  const [counts, setCounts] = useState<ClearCounts | null>(null);
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"idle" | "counting" | "deleting">("idle");
  const [deleted, setDeleted] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const today = todayIn(workspace.timezone);
  const busy = state !== "idle";
  const wrong = to > today ? "Choose today or an earlier day." : from && to && from > to ? "Choose the first day or a later one." : null;
  const ready = isDay(to) && !wrong && kinds.length > 0;
  const total = counts ? sum(counts) : 0;
  const period = !from ? `up to and including ${long(to)}` : from === to ? `on ${long(to)}` : `from ${long(from)} to ${long(to)}`;
  const request = { from: from || null, to, kinds };

  /** Counts belong to one choice, so any change means looking again. */
  const change = (apply: () => void) => { apply(); setCounts(null); setTyped(""); setError(null); };
  const failed = (e: unknown) => setError(e instanceof Error ? e.message : "That did not work. Try again.");

  const look = async () => {
    setState("counting");
    setError(null);
    try { setCounts(await countOldData(wid, request)); setTyped(""); } catch (e) { failed(e); }
    setState("idle");
  };
  const run = async () => {
    setState("deleting");
    setDeleted(0);
    setError(null);
    let so = 0;
    try {
      await clearOldData(wid, request, (n) => { so = n; setDeleted(n); });
      toast(`${items(so)} deleted`);
      setKinds([]);
    } catch (e) {
      failed(e);
      if (so) toast(`${items(so)} deleted before it stopped`);
    }
    setCounts(null);
    setTyped("");
    setState("idle");
  };

  return (
    <Section title="Clear old data" intro="Permanently delete items from the dates you choose, to keep your database small. Spaces, lists, docs, whiteboards, goals, people and settings always stay.">
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (busy) return; if (counts && total && typed.trim() === "DELETE") void run(); else if (!counts && ready) void look(); }}>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <legend className="mb-2 text-sm font-medium">1. Choose the dates</legend>
          <div className="flex flex-wrap gap-2">
            {AGES.map((a) => {
              const day = toDay(subMonths(fromDay(today), a.months));
              const on = !from && to === day;
              return <Button key={a.months} size="sm" aria-pressed={on} className={on ? "border-brand! bg-brand-soft! text-brand-ink!" : ""} onClick={() => change(() => { setFrom(""); setTo(day); })}>{a.label}</Button>;
            })}
          </div>
          <div className="grid max-w-md gap-3 sm:grid-cols-2">
            <Field label="First day" hint="Leave empty to start at the beginning.">{(p) => <Input {...p} type="date" max={today} value={from} onChange={(e) => change(() => setFrom(e.target.value))} />}</Field>
            <Field label="Last day" hint="This day is included." error={wrong}>{(p) => <Input {...p} type="date" max={today} value={to} onChange={(e) => change(() => setTo(e.target.value))} />}</Field>
          </div>
          <p className="text-xs text-ink-3">A day runs from midnight to midnight in the workspace timezone, {workspace.timezone.replaceAll("_", " ")}.</p>
        </fieldset>

        <fieldset disabled={busy} className="min-w-0">
          <legend className="mb-1 text-sm font-medium">2. Choose what to delete</legend>
          {CLEAR_KINDS.map((k) => (
            <label key={k.id} className="-mx-2 flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-sunken has-focus-visible:outline-2 has-focus-visible:outline-brand">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand" checked={kinds.includes(k.id)}
                onChange={(e) => { const on = e.target.checked; change(() => setKinds(CLEAR_KINDS.map((x) => x.id).filter((x) => (x === k.id ? on : kinds.includes(x))))); }} />
              <span className="min-w-0"><span className="block text-sm font-medium">{k.label}</span><span className="block text-[13px] text-ink-3">{k.note}</span></span>
            </label>
          ))}
        </fieldset>

        {error && <ErrorNote>{error}</ErrorNote>}
        {!counts && <Button type="submit" busy={state === "counting"} disabled={!ready}>Check what will be deleted</Button>}

        {counts && total === 0 && <p role="status" className="rounded-lg bg-sunken px-3 py-2.5 text-sm">Nothing to delete {period}.</p>}
        {counts && total > 0 && (
          <div className="max-w-md space-y-4 rounded-xl border border-danger/40 p-4">
            <div role="status">
              <p className="text-sm font-medium">This will be deleted, {period}:</p>
              <ul className="mt-2 space-y-1 text-sm">
                {CLEAR_KINDS.filter((k) => kinds.includes(k.id)).map((k) => <li key={k.id} className="flex justify-between gap-4"><span className="text-ink-2">{k.label}</span><span className="font-medium tabular-nums">{(counts[k.id] ?? 0).toLocaleString("en")}</span></li>)}
              </ul>
            </div>
            <p className="text-[13px] text-ink-3">
              It is gone for everyone in the workspace and can’t be undone.
              {!!(counts.finished || counts.time) && " Reports, dashboards and goals that count these will show lower numbers."}
            </p>
            <Field label="Type DELETE to confirm">{(p) => <Input {...p} value={typed} autoComplete="off" disabled={busy} onChange={(e) => setTyped(e.target.value)} />}</Field>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="danger" busy={state === "deleting"} disabled={typed.trim() !== "DELETE"}>Delete {items(total)}</Button>
              {!busy && <Button variant="ghost" onClick={() => { setCounts(null); setTyped(""); }}>Cancel</Button>}
            </div>
            {state === "deleting" && <p role="status" className="text-[13px] text-ink-3">{deleted ? `${items(deleted)} deleted so far.` : "Deleting…"} Keep this page open until it is finished.</p>}
          </div>
        )}
      </form>
    </Section>
  );
}
