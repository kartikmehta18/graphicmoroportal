import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/constants";

/** Lets people install the app. iPhones and iPads only allow notifications after that. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME, short_name: APP_NAME, description: "Tasks, daily updates, chat and scheduled posts for your team, in one place.",
    id: "/start", start_url: "/start", scope: "/", display: "standalone", background_color: "#ececec", theme_color: "#ececec",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
