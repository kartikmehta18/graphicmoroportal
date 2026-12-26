import type { Mood, Platform, PostStatus, Priority, Status } from "./types";

export const APP_NAME = "GM Updates";

/** Swatches for workspaces, spaces and statuses. All hold white text at AA for large/bold labels. */
export const COLORS = ["#0B6E5A", "#2F6DB5", "#B4540A", "#A63D57", "#5B6B2E", "#0E7490", "#8A4B9C", "#946200", "#4B5A54", "#C2382B"];

export const defaultStatuses = (): Status[] => [
  { id: "todo", name: "To do", color: "#7A8781", kind: "open" },
  { id: "doing", name: "In progress", color: "#2F6DB5", kind: "active" },
  { id: "review", name: "In review", color: "#C77D0A", kind: "active" },
  { id: "done", name: "Done", color: "#0B6E5A", kind: "done" },
];

export const PRIORITIES: { id: Priority; label: string; color: string; rank: number }[] = [
  { id: "urgent", label: "Urgent", color: "#C2382B", rank: 0 },
  { id: "high", label: "High", color: "#C77D0A", rank: 1 },
  { id: "normal", label: "Normal", color: "#2F6DB5", rank: 2 },
  { id: "low", label: "Low", color: "#7A8781", rank: 3 },
];
export const priorityOf = (p: Priority | null) => PRIORITIES.find((x) => x.id === p) ?? null;

export const PLATFORMS: { id: Platform; label: string; color: string }[] = [
  { id: "team", label: "Team channel", color: "#0B6E5A" },
  { id: "instagram", label: "Instagram", color: "#A63D57" },
  { id: "facebook", label: "Facebook", color: "#2F6DB5" },
  { id: "linkedin", label: "LinkedIn", color: "#0E7490" },
  { id: "x", label: "X", color: "#4B5A54" },
  { id: "youtube", label: "YouTube", color: "#C2382B" },
  { id: "tiktok", label: "TikTok", color: "#8A4B9C" },
  { id: "blog", label: "Blog", color: "#B4540A" },
  { id: "newsletter", label: "Newsletter", color: "#946200" },
];
export const POST_STATUSES: { id: PostStatus; label: string; color: string }[] = [
  { id: "idea", label: "Idea", color: "#7A8781" },
  { id: "draft", label: "Draft", color: "#2F6DB5" },
  { id: "scheduled", label: "Scheduled", color: "#C77D0A" },
  { id: "published", label: "Published", color: "#0B6E5A" },
];
export const MOODS: { id: Mood; label: string; emoji: string }[] = [
  { id: "great", label: "Great", emoji: "☀️" },
  { id: "good", label: "Good", emoji: "🌤️" },
  { id: "okay", label: "Okay", emoji: "⛅" },
  { id: "rough", label: "Rough", emoji: "🌧️" },
];
export const REACTIONS = ["👍", "❤️", "🎉", "👀", "🙌", "😂", "✅", "🚀"];
