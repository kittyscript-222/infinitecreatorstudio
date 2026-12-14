import { z } from "zod";
import type { profiles } from "./db/schema";
export type Profile = typeof profiles.$inferSelect;
export const prompts = [
  [
    "niche",
    "What do you do, in your own words?",
    "Tell us whom you help and what changes for them.",
  ],
  [
    "offerSummary",
    "What do you sell?",
    "Describe your products, services or free resources. Set exact prices in Offers.",
  ],
  [
    "pillars",
    "Which topics do you return to?",
    "Separate your content pillars with commas.",
  ],
  [
    "platforms",
    "Where do you post?",
    "For example, Instagram, TikTok or YouTube.",
  ],
  [
    "audienceSummary",
    "Who are you talking to?",
    "Picture a single reader and explain their situation in one sentence.",
  ],
  [
    "audienceName",
    "Who are they, in one line?",
    "A team lead who cannot switch off at night.",
  ],
  [
    "audienceSituation",
    "What do their days look like?",
    "Where are they, and how do they spend their time?",
  ],
  [
    "audiencePain",
    "How do they describe the problem?",
    "Use a line you have actually heard.",
  ],
  [
    "audienceTried",
    "What have they already tried?",
    "Avoid repeating advice that did not help.",
  ],
  [
    "audienceDesire",
    "What do they want instead?",
    "Use their language for the outcome.",
  ],
  [
    "audienceWords",
    "What words do they actually use?",
    "Separate their everyday phrases with commas.",
  ],
  [
    "audienceObjections",
    "Why do they hesitate to buy?",
    "Include the reasons they give you.",
  ],
  [
    "audienceHandling",
    "How do you answer that hesitation?",
    "Share specific evidence and limitations.",
  ],
  [
    "audienceNot",
    "Who is this offer unsuitable for?",
    "Describe when someone should choose another solution.",
  ],
  [
    "audienceStage",
    "Where are they right now?",
    "This determines how much context to give them.",
  ],
  [
    "storyOrigin",
    "What got you here?",
    "Think of a turning point that shaped your work.",
  ],
  [
    "storyMoments",
    "Which scenes could you tell on camera?",
    "One moment per line. Remove identifying client information.",
  ],
  [
    "storyDetails",
    "What details make this yours?",
    "Include places, routines and small details.",
  ],
  [
    "voiceSamples",
    "Share your own words",
    "Paste captions, import an export file or dictate a short sample.",
  ],
  [
    "voiceSummary",
    "How should your writing sound?",
    "Describe your rhythm, tone and words to avoid.",
  ],
  [
    "aboutHeadline",
    "Introduce yourself in one line",
    "Optional closing slide headline.",
  ],
  [
    "aboutBody",
    "What should readers know about you?",
    "Only include details you want on a public slide.",
  ],
] as const;
export const groups = [
  ["The business", 0, 4],
  ["The person", 4, 15],
  ["Your life", 15, 18],
  ["The voice", 18, 20],
  ["About slide", 20, 22],
] as const;
export type Key = (typeof prompts)[number][0];
export type Answers = Record<Key, string>;
export const responses = (p: Profile) =>
  Object.fromEntries(
    prompts.map(([k]) => {
      const v = p[k];
      return [k, Array.isArray(v) ? v.join(", ") : (v ?? "")];
    }),
  ) as Answers;
export function completion(p: Answers) {
  const required = prompts.slice(0, 20);
  return Math.round(
    (100 * required.filter(([k]) => p[k].trim()).length) / required.length,
  );
}
export const brandSchema = z
  .object({
    answers: z.record(z.enum(prompts.map(([k]) => k)), z.string().max(12000)),
    revision: z.number().int().nonnegative(),
    learnEdits: z.boolean(),
    aboutEnabled: z.boolean(),
  })
  .superRefine(({ answers: a }, ctx) => {
    for (const [k] of prompts)
      if (k !== "voiceSamples" && a[k]?.length > 2000)
        ctx.addIssue({ code: "custom", message: "Too long" });
    if (
      !["", "unaware", "problem_aware", "solution_aware", "ready"].includes(
        a.audienceStage,
      )
    )
      ctx.addIssue({ code: "custom", message: "Unknown stage" });
  });
export function importCaptions(raw: string, json: boolean) {
  if (!json) return raw.trim().slice(0, 12000);
  const data: unknown = JSON.parse(raw);
  const items = Array.isArray(data)
    ? data
    : data && typeof data === "object" && "posts" in data
      ? data.posts
      : null;
  if (!Array.isArray(items)) throw Error("Expected a posts array");
  const result = new Set<string>();
  for (const row of items) {
    const s =
      typeof row === "string"
        ? row
        : (row?.caption?.text ??
          row?.caption ??
          row?.title ??
          row?.media?.[0]?.title ??
          row?.text);
    if (typeof s === "string" && s.trim()) result.add(s.trim());
  }
  if (!result.size) throw Error("No captions found");
  return [...result].join("\n\n").slice(0, 12000);
}
export const money = z.object({
  avatarId: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.uuid().nullable(),
  ),
  name: z.string().trim().min(1).max(100),
  price: z
    .string()
    .regex(/^\d{1,7}(\.\d{1,2})?$/)
    .transform((x) => Math.round(Number(x) * 100)),
  currency: z.enum(["USD", "EUR", "GBP", "AUD", "CAD", "NZD"]),
  details: z.string().trim().min(1).max(2000),
  goal: z.enum([
    "Sell offer",
    "Book a call",
    "Join list",
    "Keep talking",
    "Research",
  ]),
  instructions: z.string().max(2000),
  keyword: z.string().trim().max(64),
});
