import type { TemplateTask } from "@/lib/types";
import type { TemplateContent } from "./model";

type Extra = Partial<Omit<TemplateTask, "title" | "dueInDays" | "subtasks">> & { subtasks?: [string, number | null][] };
const task = (title: string, dueInDays: number | null, { subtasks = [], ...x }: Extra = {}): TemplateTask => ({
  title, dueInDays, description: "", priority: null, tags: [], estimateMinutes: null, checklist: [], ...x, subtasks: subtasks.map(([t, d]) => ({ title: t, dueInDays: d })),
});

/** Ready-made plans for a design and video studio. They only reach the workspace when somebody picks one. */
export const STARTERS: (TemplateContent & { id: string })[] = [
  {
    id: "starter-reel", kind: "task", name: "Reel edit", description: "One short vertical video, from footage to approval.",
    tasks: [task("Edit reel", 4, {
      description: "**Client:**\n**Goal of this reel:**\n**Footage link:**", tags: ["reel"], estimateMinutes: 300,
      checklist: ["Hook lands in the first two seconds", "Captions checked for spelling", "Music is cleared for business use", "Text stays inside the safe area", "Cover image picked"],
      subtasks: [["Pick the best takes", 1], ["Rough cut", 2], ["Sound, captions and color", 3], ["Send for approval", 4]],
    })],
  },
  {
    id: "starter-kickoff", kind: "task", name: "Client kickoff", description: "Everything to settle before work starts.",
    tasks: [task("Kick off with the client", 3, {
      priority: "high", tags: ["client"], checklist: ["Agreement signed", "First payment received", "Logo files and fonts collected", "Logins shared safely", "One person named for approvals"],
      subtasks: [["Send the welcome note and questions", 0], ["Hold the kickoff call", 2], ["Write down scope, dates and rounds of changes", 3]],
    })],
  },
  {
    id: "starter-logo", kind: "list", name: "Logo project", description: "From first call to final files in about three weeks.",
    tasks: [
      task("Talk through the brand with the client", 1, { checklist: ["What they sell and to whom", "Names they compare themselves to", "Where the logo will be used"] }),
      task("Collect references and agree on a mood", 3),
      task("Sketch ideas on paper", 6, { description: "Aim for quantity first. Pick three worth drawing properly.", estimateMinutes: 360 }),
      task("Draw three directions", 9, { subtasks: [["Direction A", 8], ["Direction B", 8], ["Direction C", 9]] }),
      task("Show the directions and choose one", 10, { priority: "high" }),
      task("Refine the chosen logo", 14, { checklist: ["Works at 16 pixels", "Works in one color", "Works on dark and light"] }),
      task("Export and hand over", 18, { checklist: ["SVG, PDF and PNG", "Light, dark and one-color versions", "Short usage sheet"] }),
    ],
  },
  {
    id: "starter-website", kind: "list", name: "Website build", description: "A small site of about five pages in six weeks.",
    tasks: [
      task("Agree on pages and what each one must do", 3, { priority: "high" }),
      task("Get text and photos from the client", 10, { checklist: ["Text for every page", "Photos in full size", "Contact and legal details"] }),
      task("Wireframe the pages", 10),
      task("Design home page and one inner page", 17, { subtasks: [["Phone layout", 14], ["Desktop layout", 16], ["Client review", 17]] }),
      task("Build the pages", 30, { estimateMinutes: 2400 }),
      task("Test before launch", 36, { checklist: ["Forms reach the right inbox", "Looks right on a real phone", "Every link works", "Titles and descriptions filled in", "Loads quickly on mobile data"] }),
      task("Launch", 40, { priority: "high", checklist: ["Domain points to the new site", "Old addresses redirect", "Backup made"] }),
      task("Show the client how to edit it", 42),
    ],
  },
  {
    id: "starter-social", kind: "list", name: "Monthly social calendar", description: "Plan, make and review a month of posts.",
    tasks: [
      task("Look at last month’s numbers", 1, { checklist: ["Top three posts", "Weakest three posts", "One thing to try"] }),
      task("Choose themes and dates for the month", 3, { description: "Note launches, holidays and anything the client is selling." }),
      task("Write captions", 7, { tags: ["copy"] }),
      task("Design the still posts", 10, { tags: ["design"] }),
      task("Shoot and edit the reels", 14, { tags: ["reel"], subtasks: [["Shoot day", 9], ["Edits", 13]] }),
      task("Get the client’s approval", 16, { priority: "high" }),
      task("Schedule everything", 18),
      task("Share a short month report", 30),
    ],
  },
  {
    id: "starter-shoot", kind: "list", name: "Video shoot", description: "Pre-production, shoot day and delivery.",
    tasks: [
      task("Write the script and shot list", 4),
      task("Confirm place, people and permissions", 7, { checklist: ["Location booked", "Release forms ready", "Call times sent"] }),
      task("Pack the gear", 9, { checklist: ["Batteries charged", "Cards empty", "Two microphones", "Lights and stands"] }),
      task("Shoot day", 10, { priority: "high" }),
      task("Copy footage to two places", 10),
      task("First cut", 15),
      task("Changes after feedback", 18),
      task("Final export and delivery", 20),
    ],
  },
];
