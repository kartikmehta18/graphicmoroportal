"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { LogoMark } from "@/components/ui/logo";
import { Button, Spinner } from "@/components/ui/controls";
import { FormView } from "@/features/forms/form-view";
import type { Answers, PublicForm } from "@/features/forms/model";
import { APP_NAME } from "@/lib/constants";

type State = { is: "loading" } | { is: "closed" } | { is: "offline" } | { is: "open"; form: PublicForm } | { is: "sent"; form: PublicForm; thanks: string };
const OFFLINE = "Your answers were not sent. Check your connection and try again.";
/** randomUUID needs https, and a form may be opened over plain http on an office network. */
const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** For people without an account. It talks only to /api/form and never waits for a sign-in. */
export function PublicFormPage() {
  const { wid, fid } = useParams<{ wid: string; fid: string }>();
  const url = `/api/form/${encodeURIComponent(wid)}/${encodeURIComponent(fid)}`;
  const [state, setState] = useState<State>({ is: "loading" });
  const key = useRef<string | null>(null);

  const load = useCallback(async (): Promise<State> => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.status === 404) return { is: "closed" };
      if (!res.ok) return { is: "offline" };
      return { is: "open", form: await res.json() };
    } catch { return { is: "offline" }; }
  }, [url]);
  useEffect(() => {
    let live = true;
    void load().then((s) => {
      if (!live) return;
      setState(s);
      if (s.is === "open") document.title = s.form.title;
    });
    return () => { live = false; };
  }, [load]);

  const send = async (form: PublicForm, answers: Answers, extra: string): Promise<string | null> => {
    key.current ??= newKey();
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: key.current, extra, answers }) });
      const json = (await res.json().catch(() => ({}))) as { error?: string; thanks?: string };
      if (res.status === 404) return "This form was closed while you were filling it in, so your answers were not sent.";
      if (!res.ok) return json.error ?? OFFLINE;
      key.current = null;
      setState({ is: "sent", form, thanks: json.thanks ?? "" });
      window.scrollTo(0, 0);
      return null;
    } catch { return OFFLINE; }
  };
  return (
    <Frame>
      {state.is === "loading" && <Spinner label="Opening form" />}
      {state.is === "closed" && <Notice title="This form is closed">It no longer takes answers, or the link is not complete. Check the link with the person who sent it to you.</Notice>}
      {state.is === "offline" && <Notice title="The form did not load" action={<Button onClick={() => { setState({ is: "loading" }); void load().then(setState); }}>Try again</Button>}>Check your connection and try again.</Notice>}
      {state.is === "open" && <FormView form={state.form} onSend={(a, extra) => send(state.form, a, extra)} />}
      {state.is === "sent" && <Notice title="Your answers were sent" action={<Button onClick={() => setState({ is: "open", form: state.form })}>Send another answer</Button>}>{state.thanks || "You can close this page now."}</Notice>}
    </Frame>
  );
}
export function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="paper flex min-h-full flex-col items-center px-4 py-6 sm:py-12">
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-8">{children}</div>
      <p className="mt-5 flex max-w-xl items-center gap-1.5 text-center text-xs text-ink-3"><LogoMark className="size-4 shrink-0" /><span>Made with {APP_NAME}. Never send passwords or card numbers through a form.</span></p>
    </main>
  );
}
function Notice({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="py-4">
      <h1 tabIndex={-1} ref={(el) => el?.focus()} className="font-display text-2xl leading-tight font-semibold outline-none">{title}</h1>
      <p className="mt-2 whitespace-pre-line text-ink-2 wrap-anywhere">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
