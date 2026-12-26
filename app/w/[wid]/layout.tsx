import { Suspense } from "react";
import { RequireUser } from "@/components/shell/require-user";
import { ShellSkeleton, WorkspaceShell } from "@/components/shell/workspace-shell";

export default function WorkspaceLayout({ children }: LayoutProps<"/w/[wid]">) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <RequireUser><WorkspaceShell>{children}</WorkspaceShell></RequireUser>
    </Suspense>
  );
}
