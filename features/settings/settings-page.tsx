"use client";
import { useSearchParams } from "next/navigation";
import { Bell, Building2, CircleUserRound, ListPlus, Trash2, Users } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Tabs } from "@/components/ui/controls";
import { setParam } from "@/lib/nav";
import { useWorkspace } from "@/lib/workspace-context";
import { FieldsTab } from "@/features/fields/field-manager";
import { DangerTab } from "./danger-tab";
import { NotificationsTab } from "./notifications-tab";
import { PeopleTab } from "./people-tab";
import { ProfileTab } from "./profile-tab";
import { WorkspaceTab } from "./workspace-tab";

const TABS = [
  { id: "workspace", label: "Workspace", icon: Building2, body: WorkspaceTab },
  { id: "people", label: "People", icon: Users, body: PeopleTab },
  { id: "fields", label: "Custom fields", icon: ListPlus, body: FieldsTab },
  { id: "me", label: "My profile", icon: CircleUserRound, body: ProfileTab },
  { id: "notifications", label: "Notifications", icon: Bell, body: NotificationsTab },
  { id: "danger", label: "Danger zone", icon: Trash2, body: DangerTab },
] as const;

export function SettingsPage() {
  const { workspace, role } = useWorkspace();
  const wanted = useSearchParams().get("tab");
  const tabs = TABS.filter((t) => t.id !== "danger" || role === "owner");
  const tab = tabs.find((t) => t.id === wanted) ?? tabs[0];
  const Body = tab.body;
  return (
    <>
      <PageHeader title="Settings" eyebrow={workspace.name}>
        <Tabs label="Settings" value={tab.id} onChange={(id) => setParam("tab", id, "replace")} items={tabs.map(({ id, label, icon }) => ({ id, label, icon }))} />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="max-w-3xl px-4 py-6 sm:px-6"><Body key={tab.id} /></div>
      </div>
    </>
  );
}
