import { createHash } from "node:crypto";
import { formats } from "./radar";
import type { Draft } from "./ai/model";

// Only use explicit content pillars for public-facing examples. The ID binds
// a link to its topic even if the creator reorders their pillars later.
const angles = [
  {
    id: "start",
    platform: "Instagram",
    intent: "Grow",
    title: "A first attempt at",
    description:
      "Show what a beginner can do in ten minutes. Put the starting point and the first visible change side by side.",
    why: "A small experiment gives a new reader a reason to try it today.",
    hooks: (t: string) => [
      "New to " + t + "? Start here.",
      "Got ten minutes for " + t + "?",
      "Your first step in " + t + " can be small.",
    ],
    note: "End with one way to check whether the step worked.",
  },
  {
    id: "tradeoff",
    platform: "TikTok",
    intent: "Brand",
    title: "A tradeoff behind",
    description:
      "Show two ways to approach the same task. Explain what each one costs in time, effort or flexibility.",
    why: "Seeing how you make a choice gives people a feel for your judgment.",
    hooks: (t: string) => [
      "Which approach to " + t + " fits your week?",
      "Two ways to tackle " + t + ".",
      "Here’s where I’d simplify " + t + ".",
    ],
    note: "Use the same starting point in both clips.",
  },
  {
    id: "stall",
    platform: "Instagram",
    intent: "Grow",
    title: "Where people get stuck with",
    description:
      "Start at the point someone usually gives up. Show the sign you look for and one adjustment they can try.",
    why: "Naming the exact sticking point helps viewers recognize their own situation.",
    hooks: (t: string) => [
      "Stuck on " + t + "? Check this first.",
      "Before you give up on " + t + ", try this.",
      "When does " + t + " start getting difficult?",
    ],
    note: "Freeze the frame at the decision point before showing the fix.",
  },
  {
    id: "question",
    platform: "TikTok",
    intent: "Sell",
    title: "When to get help with",
    description:
      "Compare one task a viewer can handle alone with one that benefits from feedback. Explain who your offer serves.",
    why: "A clear decision rule helps people decide whether to reach out.",
    hooks: (t: string) => [
      "When is help with " + t + " worth it?",
      "Should you handle " + t + " yourself?",
      "One question before paying for " + t + ".",
    ],
    note: "Use actual offer details and give one next step.",
  },
  {
    id: "review",
    platform: "Instagram",
    intent: "Brand",
    title: "A closer look at",
    description:
      "Show an early version of your work and the final one. Annotate one decision that changed the result.",
    why: "A visible revision makes your standards easier to understand.",
    hooks: (t: string) => [
      "One detail I’d check in " + t + ".",
      "What would you change about " + t + "?",
      "A second pass at " + t + ".",
    ],
    note: "Choose a real example you have permission to share.",
  },
  {
    id: "test",
    platform: "TikTok",
    intent: "Grow",
    title: "A simple test for",
    description:
      "Change one variable and film the two versions under the same conditions. Let viewers guess before you reveal the difference.",
    why: "The comparison gives viewers a specific question to answer.",
    hooks: (t: string) => [
      "What changes when you simplify " + t + "?",
      "A quick experiment with " + t + ".",
      "Can you spot the difference in " + t + "?",
    ],
    note: "Show both versions long enough for a fair comparison.",
  },
] as const;

export type RadarExample = {
  id: string;
  platform: Draft["platform"];
  intent: Draft["intent"];
  title: string;
  description: string;
  why: string;
  hooks: string[];
  note: string;
};
export function topicalExamples(pillars?: string[] | null): RadarExample[] {
  const topics = Array.from(
    new Set(
      (pillars ?? [])
        .map((p) =>
          p
            .replace(/\s+/g, " ")
            .trim()
            .replace(/[.?!]+$/, ""),
        )
        .filter(
          (p) => p.length >= 2 && p.length <= 60 && p.split(" ").length <= 6,
        ),
    ),
  ).slice(0, 6);
  const subjects = topics.length
    ? topics
    : ["filming at home", "planning a content week", "writing captions"];
  return subjects.flatMap((topic) => {
    const hash = createHash("sha256").update(topic).digest("hex").slice(0, 20);
    return angles.map((a) => ({
      ...a,
      id: "angle-" + a.id + "-" + hash,
      title: a.title + " " + topic,
      hooks: a.hooks(topic),
    }));
  });
}
export function radarExample(
  id: string,
  pillars?: string[] | null,
): RadarExample | undefined {
  return (id.startsWith("angle-") ? topicalExamples(pillars) : formats).find(
    (f) => f.id === id,
  );
}
