import Link from "next/link";
import { CalendarClock, CheckCircle2, MessagesSquare, Sunrise } from "lucide-react";
import { LogoMark } from "@/components/ui/logo";
import { APP_NAME } from "@/lib/constants";
import { EnterButton } from "./enter-button";

const PARTS = [
  { icon: Sunrise, title: "Daily updates", text: "Everyone shares what they finished, what is next and what is stuck. The team reads it in one feed." },
  { icon: CheckCircle2, title: "Tasks", text: "Plan in lists, boards, calendars and timelines. Overdue and pending work comes to the top of your day." },
  { icon: MessagesSquare, title: "Chat", text: "Channels, direct messages and threads beside the work, with a task one click away." },
  { icon: CalendarClock, title: "Post planner", text: "Draft posts, put them on the calendar and have them go out to a team channel on time." },
];

export default function Home() {
  return (
    <div className="paper flex min-h-full flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5">
        <span className="flex items-center gap-2 font-display text-lg font-semibold"><LogoMark />{APP_NAME}</span>
        <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-ink-2 hover:bg-sunken">Sign in</Link>
      </header>
      <main className="flex-1">
        <section className="mx-auto max-w-5xl px-5 pt-14 pb-16 sm:pt-20">
          <h1 className="max-w-3xl font-display text-4xl leading-[1.08] font-bold tracking-tight sm:text-6xl">Start the day knowing where <span className="bg-[linear-gradient(var(--sun),var(--sun))] bg-[length:100%_84%] bg-[position:0_100%] bg-no-repeat box-decoration-clone px-2 text-[#1e1e1e]">everything stands.</span></h1>
          <p className="mt-5 max-w-xl text-lg text-ink-2">{APP_NAME} keeps your team’s tasks, daily updates, conversations and scheduled posts in one shared workspace.</p>
          <div className="mt-8"><EnterButton /></div>
        </section>
        <section aria-label="What is inside" className="mx-auto max-w-5xl px-5 pb-20">
          <dl className="grid grid-cols-1 gap-3 rounded-[28px] bg-rail p-3 sm:grid-cols-2 sm:gap-4 sm:p-4">
            {PARTS.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl bg-surface p-6 shadow-card sm:p-8">
                <Icon className="size-7 fill-sun text-[#1e1e1e] dark:text-[#facc15] dark:fill-[#facc15]/25" strokeWidth={2} aria-hidden />
                <div><dt className="mt-4 font-display text-xl font-bold">{title}</dt><dd className="mt-1 text-ink-2">{text}</dd></div>
              </div>
            ))}
          </dl>
        </section>
      </main>
    </div>
  );
}
