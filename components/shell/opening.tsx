"use client";
import { useEffect, useState } from "react";
import { Button, Spinner } from "@/components/ui/controls";

/** A whole page that is waiting for the database. When that takes unusually long, it offers a way out. */
export function Opening({ label }: { label: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="flex min-h-full flex-col items-center justify-center">
      <Spinner label={label} />
      {slow && (
        <div role="alert" className="flex max-w-sm flex-col items-center gap-3 px-6 text-center text-sm text-ink-2">
          <p>This is taking longer than usual. Check your connection, then reload the page.</p>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      )}
    </div>
  );
}
