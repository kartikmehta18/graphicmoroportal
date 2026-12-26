"use client";
import { useParams } from "next/navigation";

/** Next.js keeps useSearchParams in step with these. */
export function setParam(name: string, value: string | null, mode: "push" | "replace" = "push") {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  window.history[mode === "push" ? "pushState" : "replaceState"](null, "", `${url.pathname}${url.search}`);
}
/** Opens the task panel over whatever page is showing. */
export const openTask = (id: string) => setParam("task", id);
export const closeTask = () => setParam("task", null);

/** Builds a link inside the current workspace: href("chat"), href(`l/${id}`). */
export function useHref() {
  const { wid } = useParams<{ wid: string }>();
  return (path: string) => `/w/${wid}/${path}`;
}
