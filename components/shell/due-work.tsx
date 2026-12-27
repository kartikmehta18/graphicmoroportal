"use client";
import { useEffect } from "react";
import { runDueWork } from "@/lib/data/workspaces";
import { reminderDue } from "@/lib/update-reminder";
import { useWorkspace } from "@/lib/workspace-context";

const EVERY = 5 * 60_000;
const RETRY = 60_000;

/** Asks the server to send what is due while the app is open, so that works without a scheduler too. Shows nothing. */
export function DueWork() {
  const { wid, workspace } = useWorkspace();
  useEffect(() => {
    const key = `gm-due/${wid}`;
    let asked = 0; // when the browser blocks localStorage
    const check = () => {
      const now = Date.now();
      let last = asked;
      try { last = Math.max(last, Number(localStorage.getItem(key)) || 0); } catch { /* this tab's own time is enough */ }
      if (now - last < (reminderDue(workspace, now) ? RETRY : EVERY)) return;
      asked = now;
      try { localStorage.setItem(key, String(now)); } catch { /* as above */ }
      // Nobody asked for this, so a failure is not worth a message. The next try comes by itself.
      runDueWork(wid).catch((e: unknown) => console.warn("Could not send what is due", e));
    };
    // Shortly after a change, so a new setting has arrived everywhere.
    const first = setTimeout(check, 1500);
    const timer = setInterval(check, 15_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [wid, workspace]);
  return null;
}
