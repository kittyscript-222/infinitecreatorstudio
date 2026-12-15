import { z } from "zod";
import { validReport, type BrowserReport } from "./failures";
export const reasons = [
  "Sounds AI-generated",
  "Doesn’t sound like me",
  "Weak hook",
  "Too generic",
  "Wrong audience",
  "Poor editing",
  "Unnatural pacing",
  "Other",
] as const;
export const areas = [
  "Reel Studio",
  "Edited reel",
  "Reel script",
  "Carousel",
  "Caption",
  "Trend Radar",
  "Idea Bank",
  "Planner",
  "Performance",
  "Inbox",
  "Store",
  "Account",
  "Other",
] as const;
export const stages = ["Voting", "Planned", "In progress", "Shipped"] as const;
export const states = [
  "New",
  "Reviewing",
  "Planned",
  "In progress",
  "Resolved",
  "Closed",
] as const;
export const impacts = ["Minor", "Normal", "Disruptive", "Blocked"] as const;
export type Area = (typeof areas)[number];
export const routes: Record<string, Area> = {
  reels: "Reel Studio",
  carousels: "Carousel",
  trends: "Trend Radar",
  radar: "Trend Radar",
  ideas: "Idea Bank",
  planner: "Planner",
  performance: "Performance",
  agents: "Inbox",
  store: "Store",
  settings: "Account",
};
export const diagnostic = z
  .object({
    browser: z.enum(["Safari", "Edge", "Firefox", "Chrome", "Other"]),
    system: z.enum(["iOS", "Android", "Windows", "Mac", "Linux", "Other"]),
    screen: z.enum(["Phone", "Tablet", "Desktop"]),
    errors: z.array(z.custom<BrowserReport>(validReport)).max(3),
  })
  .strict();
export const submission = z
  .object({
    id: z.uuid(),
    kind: z.enum(["Bug", "Feature", "Feedback", "Rating"]),
    area: z.enum(areas),
    detail: z.string().trim().max(3000),
    severity: z.number().int().min(0).max(3),
    notify: z.boolean(),
    learn: z.boolean(),
    rating: z.union([z.literal(1), z.literal(-1)]).optional(),
    reason: z.enum(reasons).optional(),
    diagnostics: diagnostic.optional(),
  })
  .strict()
  .refine((v) =>
    v.kind === "Rating"
      ? !!v.rating && (v.rating === 1 ? !v.reason : !!v.reason)
      : v.detail.length >= 3 && !v.rating && !v.reason,
  )
  .refine(
    (v) => !v.learn || (v.rating === -1 && !!v.reason && v.reason in guidance),
  )
  .refine((v) => !v.diagnostics || v.kind === "Bug");
export type Submission = z.infer<typeof submission>;
export const guidance: Partial<Record<(typeof reasons)[number], string>> = {
  "Sounds AI-generated":
    "Avoid stock introductions and formulaic conclusions. Use concrete, conversational phrasing.",
  "Doesn’t sound like me":
    "Prioritize the creator’s vocabulary, sentence length and cadence in approved examples.",
  "Weak hook": "Start with the most specific tension or question. Skip setup.",
  "Too generic":
    "Anchor the advice in details from the brief. Never invent anecdotes.",
  "Wrong audience": "Use the selected reader’s own vocabulary and objections.",
};
export type Ticket = {
  id: string;
  kind: string;
  area: string;
  state: string;
  detail: string;
  rating: number | null;
  reason: string | null;
  reply: string;
  updated: string;
  attached: boolean;
  learn: boolean;
};
export type BoardItem = {
  id: string;
  title: string;
  detail: string;
  stage: string;
  votes: number;
  voted: boolean;
};
export type Feed = { mine: Ticket[]; board: BoardItem[]; more: boolean };
