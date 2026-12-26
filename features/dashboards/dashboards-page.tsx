"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import { DashboardList } from "./dashboard-list";
import { DashboardView } from "./dashboard-view";

export function DashboardsPage() {
  const params = useParams<{ id?: string }>();
  // Next.js keeps one hidden copy of this page per dashboard, and useParams there follows the visible page.
  const [id] = useState(params.id ?? null);
  return id ? <DashboardView key={id} id={id} /> : <DashboardList />;
}
