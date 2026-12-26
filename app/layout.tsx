import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { TestDbLabel } from "@/components/test-db-label";
import { Toaster } from "@/components/ui/toast";
import { AuthProvider } from "@/lib/auth-context";
import { APP_NAME } from "@/lib/constants";
import "./globals.css";

const inter = Inter({ variable: "--font-body", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "Tasks, daily updates, chat and scheduled posts for your team, in one place.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Runs before first paint so a saved dark theme never flashes white.
const themeScript = `try{var t=localStorage.getItem("gm-theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.dataset.theme="dark"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
        <Toaster />
        <TestDbLabel />
      </body>
    </html>
  );
}
