"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import { BoardList } from "./board-list";
import { BoardPage } from "./board-page";

export function WhiteboardsPage() {
  const params = useParams<{ id?: string }>();
  // Next.js keeps one hidden copy of this page per board, and useParams there follows the visible page.
  const [id] = useState(params.id ?? null);
  return id ? <BoardPage key={id} id={id} /> : <BoardList />;
}
