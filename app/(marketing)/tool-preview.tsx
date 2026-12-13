import { useState } from "react";
import { ChevronRight } from "lucide-react";

export const stages = [
  {
    name: "Research",
    index: 1,
    title: "Find what is already working",
    body: "The radar reads your niche every day and scores each trend from 1 to 100. Formats that are travelling, arguments spreading, hooks nobody scrolls past. The idea bank then turns one trend into five angles, already written in your voice.",
    list: [
      "Live trends scored for your niche, not for everyone",
      "Hooks and outlines instead of a blank page",
      "Every idea keeps its score and where it came from",
    ],
  },
  {
    name: "Create",
    index: 5,
    title: "Make it look like you",
    body: "Turn a single idea into a reel or a carousel. Drop in your footage, review the cut and tune the captions before you export.",
    list: [
      "Cut pauses and reframe your clips",
      "Reuse your brand colors and type",
      "Save an edit and come back to it",
    ],
  },
  {
    name: "Publish",
    index: 6,
    title: "Plan a week in ten minutes",
    body: "Give each post a job, then place it on your calendar. Review the mix and see which posts bring people back.",
    list: [
      "See drafts and planned posts together",
      "Balance Grow, Brand and Sell",
      "Check reach, saves and shares",
    ],
  },
  {
    name: "Convert",
    index: 8,
    title: "The DMs and comments answer themselves",
    body: "Follow the conversation from a question under a post to a booked call. Review the replies and decide when to step in.",
    list: [
      "Draft replies in your voice",
      "Track open conversations",
      "Keep offers and follow-ups together",
    ],
  },
];
const previews: Record<number, [string, string, string[]]> = {
  2: [
    "Idea Bank",
    "89 ideas ready to develop",
    [
      "Why your best hooks die at second two",
      "The comment, answered on camera",
      "Myth plus receipt",
      "The voice note reel",
    ],
  ],
  3: [
    "Carousels",
    "One idea, eight slides",
    [
      "01 · Fourteen takes. Not one of them posted.",
      "02 · By take nine, your shoulders are at your ears.",
      "03 · One breath out. The fifteenth went up.",
    ],
  ],
  4: [
    "Image Library",
    "Photos for the next carousel",
    ["At the writing desk", "Close-up by the window", "Behind the scenes"],
  ],
  5: [
    "Reel Studio",
    "Your footage, already cut",
    [
      "00:00 – 00:03 · Hook",
      "00:03 – 00:12 · Setup",
      "00:12 – 00:34 · Mechanism",
      "00:34 – 00:58 · Close",
    ],
  ],
  6: [
    "Planner",
    "Scheduled this week",
    [
      "Sun 13 · Why your best hooks die at second two",
      "Wed 16 · Audit your offer before January",
      "Fri 18 · Stop posting until you pick a lane",
    ],
  ],
  7: [
    "Performance",
    "38.4k reach this month",
    ["Grow · 41% of posts", "Brand · 29% of posts", "Sell · 30% of posts"],
  ],
  8: [
    "AI agents",
    "Conversations to review",
    [
      "DM sales agent · Booking request",
      "Lead follow-up · Price objection",
      "Comment replier · Question about the offer",
    ],
  ],
  9: [
    "Pipeline",
    "4 open conversations",
    ["New · Workshop enquiry", "Follow up · Nadia", "Booked · Discovery call"],
  ],
  10: [
    "Audience",
    "People behind the numbers",
    ["New subscribers · 28", "Workshop interest · 12", "Booked a call · 9"],
  ],
  11: [
    "Train your voice",
    "One interview, four parts",
    ["The business", "The person", "Your life", "The voice"],
  ],
  12: [
    "Automations",
    "Your daily routine",
    [
      "Research · Morning scan",
      "Create · Draft hooks",
      "Convert · Review follow-ups",
    ],
  ],
  13: [
    "Plan",
    "412 credits remaining",
    ["Research · 6 new trends", "Create · 2 drafts", "Review · Weekly mix"],
  ],
};
export function ToolPreview({ index }: { index: number }) {
  const [title, heading, rows] = previews[index];
  const [selected, select] = useState(0);
  const current = rows[selected] ?? rows[0];
  return (
    <div className="tool-sample">
      <p>{title} · Studio preview</p>
      <h3>{heading}</h3>
      {rows.map((r, i) => (
        <button key={r} aria-pressed={r === current} onClick={() => select(i)}>
          {r}
          <ChevronRight size={14} />
        </button>
      ))}
      <div>
        <p>Selected · {title}</p>
        <strong>{current}</strong>
        <a
          href={
            index === 5 || index === 3 || index === 4
              ? "#auto-edit"
              : index === 11
                ? "#setup"
                : index === 13
                  ? "#savings"
                  : "#features"
          }
        >
          Explore {title} →
        </a>
      </div>
    </div>
  );
}
