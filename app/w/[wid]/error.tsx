"use client";
import { Button, EmptyState } from "@/components/ui/controls";

export default function WorkspaceError({ error, reset }: { error: Error; reset: () => void }) {
  return <EmptyState title="This page ran into a problem" action={<Button variant="primary" onClick={reset}>Try again</Button>}>Your data is safe. If it keeps happening, share this with whoever maintains the app: {error.message}</EmptyState>;
}
