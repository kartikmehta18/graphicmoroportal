import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthFrame } from "@/components/shell/auth-frame";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };
export default function LoginPage() {
  return (
    <AuthFrame title="Good morning." intro="Sign in with the Google account your team knows you by.">
      <Suspense fallback={<div className="h-11" />}><LoginForm /></Suspense>
    </AuthFrame>
  );
}
