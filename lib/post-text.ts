import type { Post } from "./types";

export const postMessageText = (p: Pick<Post, "title" | "body" | "mediaUrl">) =>
  [`**${p.title}**`, p.body, p.mediaUrl].filter(Boolean).join("\n\n").slice(0, 10000);
