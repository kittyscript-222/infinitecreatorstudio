import { Temporal } from "@js-temporal/polyfill";
import type { Card, Post } from "./week";
import { rate } from "./calendar";

export type Objective = "Engagement" | "Saves" | "Shares";
type Sample = Pick<
  Post,
  | "platform"
  | "format"
  | "published"
  | "reach"
  | "likes"
  | "comments"
  | "shares"
  | "saves"
>;
export function formatEvidence(
  posts: Sample[],
  target: string,
  objective: Objective,
  now: Date,
) {
  const eligible = posts.filter(
    (p) =>
      p.platform === target &&
      p.reach > 0 &&
      +p.published <= +now &&
      +p.published >= +now - 90 * 86400000,
  );
  function group(format: string) {
    const values = eligible
      .filter((p) => p.format === format)
      .map((p) =>
        objective === "Engagement"
          ? rate(p)
          : (100 * (objective === "Shares" ? p.shares : p.saves)) / p.reach,
      )
      .sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    return {
      count: values.length,
      median: values.length
        ? (values[mid] + values[Math.floor((values.length - 1) / 2)]) / 2
        : 0,
    };
  }
  const reels = group("Reel"),
    carousels = group("Carousel");
  const preferred: Card["kind"] | undefined =
    Math.min(reels.count, carousels.count) < 3 ||
    Math.abs(reels.median - carousels.median) < 0.01
      ? undefined
      : reels.median > carousels.median
        ? "reel"
        : "carousel";
  return { preferred, reels, carousels };
}

// The opening doubles as a usable first line for the local template.
export const angles = [
  [
    "A first step toward",
    "Demonstrate one small change a beginner can make today.",
  ],
  [
    "A simple checklist for",
    "Walk through the three things to prepare before starting.",
  ],
  [
    "What changed my mind about",
    "Describe a real moment that changed your approach.",
  ],
  [
    "One question to ask before",
    "Answer a beginner question using their own words.",
  ],
  ["A mistake to avoid with", "Show the mistake and correct it on screen."],
  ["Two paths to", "Compare the cost and effort of two approaches."],
  ["A quick test for", "Give readers a way to check their progress."],
  [
    "What nobody sees behind",
    "Show a behind-the-scenes decision and its tradeoff.",
  ],
  [
    "A ten-minute exercise for",
    "Demonstrate an exercise with a timer and a clear stopping point.",
  ],
  [
    "The hidden cost of",
    "Name one overlooked expense and how to budget for it.",
  ],
  [
    "A common myth about",
    "Contrast one misconception with verifiable evidence.",
  ],
  ["How to measure", "Explain one useful metric with an example calculation."],
  [
    "What to keep when simplifying",
    "Show what you would remove from a busy workflow.",
  ],
  [
    "A practical example of",
    "Walk through an example using only details you can share.",
  ],
  ["The first sign of progress with", "Identify a small observable milestone."],
  [
    "Where people get stuck with",
    "Address a recurring obstacle without blaming the reader.",
  ],
  ["A reader question about", "Answer an anonymized audience question."],
  ["The tools I use for", "Demonstrate a tool and a free alternative."],
  [
    "Before and after",
    "Compare two versions of the same work and explain the edits.",
  ],
  [
    "What I would change about",
    "Reflect on a genuine lesson and one change to try.",
  ],
  ["A useful shortcut for", "Show how to reduce one repetitive task."],
  [
    "The hardest part of",
    "Answer the most common objection with a concrete example.",
  ],
  [
    "A realistic timeline for",
    "Map the steps and note what can delay progress.",
  ],
  [
    "When to ask for help with",
    "Explain when to continue independently and when to seek support.",
  ],
  [
    "A decision guide to",
    "Show which option suits each of two different needs.",
  ],
  ["The next milestone in", "Help readers choose a clear goal for next month."],
  ["How to prepare for", "Show the first session or first day in detail."],
  ["What matters most for", "Rank three decisions by their practical impact."],
  ["A final check before", "Offer a short self-assessment and one next step."],
  [
    "What comes after",
    "Recap the series and invite a question for the next one.",
  ],
] as const;
export function campaignDates(start: string, pace: number, occupied: string[]) {
  if (![2, 3, 5, 7].includes(pace)) throw Error("Invalid cadence");
  const day = Temporal.PlainDate.from(start),
    taken = new Set(occupied);
  const dates: string[] = [];
  for (let offset = 0; offset < 30; offset += 7) {
    const available = Array.from({ length: Math.min(7, 30 - offset) }, (_, i) =>
      day.add({ days: offset + i }).toString(),
    ).filter((d) => !taken.has(d));
    const count = Math.min(
      available.length,
      Math.ceil((Math.min(7, 30 - offset) * pace) / 7),
    );
    for (let i = 0; i < count; i++)
      dates.push(available[Math.floor((i * available.length) / count)]);
  }
  return dates;
}
export function campaignCards(
  dates: string[],
  topic: string,
  source: string,
  platform: Card["platform"],
  sell: boolean,
  preferred?: Card["kind"],
): Card[] {
  const highlights = transcriptHighlights(source, dates.length);
  const notes = highlights.length
    ? highlights
    : source.trim()
      ? [source.trim()]
      : [];
  const focus = topic.trim().replace(/\s+/g, " ").slice(0, 150);
  if (focus.length < 2 || dates.length > 30)
    throw Error("Check topic and dates");
  return dates.map((date, i) => {
    const position = Math.floor((i * 30) / dates.length);
    const intent =
      sell && (i === dates.length - 1 || (i + 1) % 5 === 0)
        ? "Sell"
        : i % 3 === 1
          ? "Brand"
          : "Grow";
    const kind =
      platform === "YouTube"
        ? "reel"
        : preferred
          ? i % 3 === 1
            ? preferred === "reel"
              ? "carousel"
              : "reel"
            : preferred
          : i % 2
            ? "carousel"
            : "reel";
    const prompt =
      angles[position][1] +
      (intent === "Sell"
        ? " Connect it to the offer and give one next step."
        : "");
    const note = notes[Math.floor((i * notes.length) / dates.length)]?.slice(
      0,
      500,
    );
    return {
      date,
      brief: [focus, prompt, note].filter(Boolean).join("\n"),
      intent,
      kind,
      mode:
        intent === "Brand" ? "Story" : kind === "carousel" ? "List" : "Teach",
      platform,
      filmed: false,
      angle: position,
    };
  });
}

// Split by sentence, then spread the strongest independent details over the
// full recording. Keep original wording for the creator to review.
export function transcriptHighlights(source: string, slots: number) {
  const sentences = Array.from(
    new Set(
      source
        .slice(0, 50000)
        .split(/\n+|(?<=[.!?])\s+/u)
        .map((line) => line.trim().replace(/\s+/g, " "))
        .filter((line) => line.length >= 12),
    ),
  );
  const score = (line: string) =>
    Number(/\d/.test(line)) * 3 +
    Number(
      /\b(because|learned|instead|example|mistake|changed|first|before|after)\b/i.test(
        line,
      ),
    ) *
      2 +
    Number(line.length >= 35 && line.length <= 200) * 2 -
    Number(/^(and|so|um|uh|but|yeah)\b/i.test(line)) * 2;
  const count = Math.min(slots, sentences.length);
  return Array.from({ length: count }, (_, i) =>
    sentences
      .slice(
        Math.floor((i * sentences.length) / count),
        Math.floor(((i + 1) * sentences.length) / count),
      )
      .sort((a, b) => score(b) - score(a))[0]
      .slice(0, 500),
  );
}
