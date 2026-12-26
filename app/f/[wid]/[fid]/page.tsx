import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui/controls";
import { Frame, PublicFormPage } from "./public-form";

// Static on purpose: a title made from the form would tell strangers and link previews whether it exists.
export const metadata: Metadata = { title: "Form", description: "Fill in this form.", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Outside /w, so nothing here asks for a sign-in. */
export default function Page() {
  return <Suspense fallback={<Frame><Spinner label="Opening form" /></Frame>}><PublicFormPage /></Suspense>;
}
