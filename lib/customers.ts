import { z } from "zod";
import type { Profile } from "./brand";
const text = z.string().trim().max(600);
export const stages = {
  unaware: "Just noticing the problem",
  problem_aware: "Looking for an answer",
  solution_aware: "Comparing solutions",
  ready: "Ready to choose",
};
export const answersSchema = z.object({
  who: text.min(1),
  day: text,
  problem: z.string().trim().min(1).max(220),
  tried: text,
  desire: z.string().trim().min(1).max(200),
  language: z
    .string()
    .trim()
    .min(1)
    .max(600)
    .refine((s) => s.split("\n").every((l) => l.length <= 160)),
  avoid: text,
  unsuitable: text,
  stage: z.enum(["unaware", "problem_aware", "solution_aware", "ready"]),
  objections: z
    .array(
      z.object({
        concern: z.string().trim().min(1).max(200),
        answer: z.string().trim().min(1).max(220),
      }),
    )
    .max(5),
});
export type CustomerAnswers = z.infer<typeof answersSchema>;
export const customerInput = z.object({
  id: z.uuid().optional(),
  revision: z.number().int().nonnegative(),
  name: z.string().trim().min(1).max(80),
  answers: answersSchema,
});
export type Customer = {
  id: string;
  revision: number;
  name: string;
  answers: CustomerAnswers;
  archived: boolean;
};
export type Choice = Pick<Customer, "id" | "name"> & { phrase: string };
export const choices = (rows: Customer[]): Choice[] =>
  rows
    .filter((p) => !p.archived)
    .map((p) => ({
      id: p.id,
      name: p.name,
      phrase: p.answers.language.split("\n")[0],
    }));
export function fromBrand(p?: Profile): CustomerAnswers {
  const concern = p?.audienceObjections?.trim(),
    answer = p?.audienceHandling?.trim();
  return {
    who: (p?.audienceSummary || p?.audienceName || "").slice(0, 600),
    day: (p?.audienceSituation || "").slice(0, 600),
    problem: (p?.audiencePain || "").slice(0, 220),
    tried: (p?.audienceTried || "").slice(0, 600),
    desire: (p?.audienceDesire || "").slice(0, 200),
    language: (p?.audienceWords || "")
      .split(/,\s*|\n/)
      .map((s) => s.trim().slice(0, 160))
      .filter(Boolean)
      .join("\n")
      .slice(0, 600),
    avoid: "",
    unsuitable: (p?.audienceNot || "").slice(0, 600),
    stage: p?.audienceStage ?? "problem_aware",
    objections:
      concern || answer
        ? [
            {
              concern: (concern ?? "").slice(0, 200),
              answer: (answer ?? "").slice(0, 220),
            },
          ]
        : [],
  };
}
// An explicit null uses the studio reader even when the offer has a profile.
export function targetId(
  chosen?: string | null,
  source?: string | null,
  product?: string | null,
) {
  return chosen !== undefined
    ? chosen
    : source !== undefined
      ? source
      : (product ?? null);
}
export function withCustomer(base: Profile, customer?: Customer): Profile {
  if (!customer) return base;
  const a = customer.answers;
  return {
    ...base,
    audienceName: customer.name,
    audienceSummary: a.who,
    audienceSituation: a.day,
    audiencePain: a.problem,
    audienceTried: a.tried,
    audienceDesire: a.desire,
    audienceWords: a.language,
    audienceStage: a.stage,
    audienceNot: a.unsuitable,
    audienceObjections: a.objections.map((o) => o.concern).join("\n"),
    audienceHandling: a.objections.map((o) => o.answer).join("\n"),
  };
}
export function customerGuidance(a: CustomerAnswers) {
  return {
    phrases: a.language
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
    objections: a.objections,
    avoid: a.avoid,
    stage: stages[a.stage],
  };
}
