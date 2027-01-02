import { postingGoals } from "./posting-goals";
import { designSchema, contrast } from "./design";
import { forecastLog } from "./forecast-log";
import { taste } from "./creator-taste";
import { dnaSchema } from "./creative-dna";
import { library } from "./creative-memory";
import { z } from "zod";
import { platform } from "./ai/model";
import type { Post } from "./week";
import { rate } from "./calendar";
import { formatEvidence } from "./director";

const text = z.string().trim().max(500);
const number = z
  .string()
  .trim()
  .regex(/^\d{1,7}(?:\.\d{1,2})?$/)
  .transform(Number);
export const brain = z.object({
  goal: z.enum(["Engagement", "Saves", "Shares"]),
  audience: text,
  language: text,
  stories: text,
  beliefs: text,
  avoid: text,
  objections: text,
  useAI: z.boolean(),
  adaptCopy: z.boolean().optional(),
  ignoredOpenings: z.array(z.string().max(30)).max(20).optional(),
  muted: z.array(z.string().max(24)).max(26).optional(),
  since: z.iso.datetime().optional(),
  autoOpenings: z.boolean().optional(),
  researchLinks: z
    .array(
      z.strictObject({
        handle: z.string().regex(/^[a-z0-9._]{1,30}$/),
        url: z
          .string()
          .max(350)
          .regex(
            /^https:\/\/(?:www\.)?instagram\.com\/(?:p|tv|reel)\/[\w-]+\/?$/,
          ),
      }),
    )
    .max(10)
    .optional(),
  research: z.string().trim().max(1800).optional(),
  guideDesign: designSchema
    .pick({ name: true, fonts: true, palette: true })
    .strict()
    .refine((d) => contrast(d.palette) >= 4.5)
    .optional(),
  styleNotes: text.optional(),
  previous: z.array(text).max(3).optional(),
});
// Some existing accounts only saved learning preferences. Normalize on
// read, without rewriting their settings or relaxing validation on new saves.
export const storedBrain = brain.extend({
  goal: brain.shape.goal.catch("Engagement"),
  audience: text.default(""),
  language: text.default(""),
  stories: text.default(""),
  beliefs: text.default(""),
  avoid: text.default(""),
  objections: text.default(""),
  useAI: brain.shape.useAI.default(false),
});
export const costs = z.object({
  lead: z.string().trim().max(70),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  fee: z.number().nonnegative().max(1e7),
  hours: z.number().min(0).max(10000),
  hourly: z.number().min(0).max(1e7),
  expenses: z.number().min(0).max(1e7),
});
export const costForm = costs
  .extend({ fee: number, hours: number, hourly: number, expenses: number })
  .pipe(costs);
export function margin(c: z.infer<typeof costs>) {
  const revenue = Math.round(c.fee * 100);
  const cost =
    Math.round(c.hours * Math.round(c.hourly * 100)) +
    Math.round(c.expenses * 100);
  return {
    cost,
    profit: revenue - cost,
    percent: revenue ? ((revenue - cost) * 100) / revenue : null,
  };
}
const count = z.number().int().min(0).max(1e9);
export const observation = z.object({
  creator: z.string().trim().min(1).max(64),
  network: z.enum(platform),
  title: z.string().trim().min(2).max(140),
  views: count,
  baseline: count.positive(),
  url: z.string().max(400),
});
export const watch = z.array(observation).max(10);
export const outcomes = z.record(
  z.uuid(),
  z.object({
    leads: count,
    bookings: count,
    visits: count.optional(),
    subscribers: count.optional(),
    qualified: count.optional(),
    external: z.number().min(0).max(1e7),
  }),
);
export const decision = z.object({
  key: z.string().regex(/^[a-f0-9]{64}$/),
  date: z.iso.date(),
  action: z.enum(["keep", "skip"]),
});
export type Decision = z.infer<typeof decision>;
export const records = {
  postingGoals,
  forecastLog,
  taste,
  dna: dnaSchema,
  decisions: z.array(decision).max(100),
  brain,
  files: library,
  watch,
  outcomes,
  costs: z.array(costs).max(24),
};
export type Brain = z.infer<typeof brain>;
export type Watch = z.infer<typeof watch>;
export type Costs = z.infer<typeof costs>;
export type Outcomes = z.infer<typeof outcomes>;

export function evidence(posts: Post[], goal: Brain["goal"], now: Date) {
  const results = posts.filter(
    (p) =>
      p.reach >= 100 &&
      +p.published <= +now - 86400000 &&
      +p.published >= +now - 90 * 86400000,
  );
  const score = (p: Post) =>
    goal === "Engagement"
      ? rate(p)
      : (100 * (goal === "Saves" ? p.saves : p.shares)) / p.reach;
  const winners = platform.flatMap((network) => {
    const group = results
      .filter((p) => p.platform === network)
      .sort((a, b) => score(b) - score(a));
    if (group.length < 3) return [];
    const mid = Math.floor(group.length / 2);
    const median =
      (score(group[mid]) + score(group[Math.floor((group.length - 1) / 2)])) /
      2;
    const top = group[0];
    if (score(top) <= median) return [];
    const preferred = formatEvidence(results, network, goal, now).preferred;
    return [
      {
        network,
        top,
        median,
        value: score(top),
        count: group.length,
        preferred,
        lift: score(top) - median,
      },
    ];
  });
  return winners.sort((a, b) => b.lift - a.lift);
}
export function guidance(memory: Brain | null) {
  if (!memory?.useAI) return;
  const { audience, language, stories, beliefs, avoid, objections } = memory;
  return {
    audience,
    language,
    stories,
    beliefs,
    avoid,
    objections,
    styleNotes: memory.styleNotes,
    ...(memory.research ? { researchHypotheses: memory.research } : {}),
  };
}

// Only bounded editorial traits cross the provider boundary, never source copy.
export function creativeSignal(
  posts: Post[],
  network: string,
  goal: Brain["goal"],
  now: Date,
) {
  const best = evidence(posts, goal, now).find((w) => w.network === network);
  if (!best) return;
  const title = best.top.title.trim();
  return {
    goal,
    format: best.preferred,
    opening: title.includes("?")
      ? "question"
      : /\d/.test(title)
        ? "numbered example"
        : title.split(/\s+/).length <= 8
          ? "short statement"
          : "specific scene",
  };
}
