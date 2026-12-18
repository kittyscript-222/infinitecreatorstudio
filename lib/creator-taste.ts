import { z } from "zod";
import type { Draft } from "./ai/model";
export const choices = [
  "More like this",
  "Less like this",
  "Doesn’t sound like me",
  "Too generic",
  "Make it more specific",
  "Remember this edit",
] as const;
export const traits = [
  "question",
  "first person",
  "direct address",
  "number",
  "short hook",
  "concise body",
] as const;
export const opinion = z.object({
  piece: z.uuid(),
  version: z.number().int().positive(),
  at: z.iso.datetime(),
  kind: z.enum(["carousel", "reel"]),
  choice: z.enum(choices),
  traits: z.array(z.enum(traits)).max(6),
  removed: z.array(z.enum(traits)).max(6).optional(),
});
export type Opinion = z.infer<typeof opinion>;
export const taste = z.array(opinion).max(60);
export function describe(d: Pick<Draft, "lines">): Opinion["traits"] {
  const hook = d.lines[0];
  const tests = [
    /[?？]/.test(hook),
    /\b(i|i’m|my|we|our)\b/i.test(hook),
    /\byou(r)?\b/i.test(hook),
    /\p{N}/u.test(hook),
    hook.trim().split(/\s+/).length <= 6,
    d.lines.slice(1).every((l) => l.trim().split(/\s+/).length <= 13),
  ];
  return traits.filter((_, i) => tests[i]);
}
export function tasteGuidance(rows: Opinion[], kind: string, since?: string) {
  const recent = rows
    .filter(
      (r) =>
        r.kind === kind && (!since || Date.parse(r.at) >= Date.parse(since)),
    )
    .slice(0, 16);
  const votes = recent.filter((r) =>
    ["More like this", "Remember this edit", "Less like this"].includes(
      r.choice,
    ),
  );
  const notes: string[] = [];
  if (
    recent
      .slice(0, 6)
      .filter(
        (r) =>
          r.choice === "Too generic" || r.choice === "Make it more specific",
      ).length >= 3
  )
    notes.push("Start on a specific action or detail supplied by the creator.");
  if (
    recent.slice(0, 6).filter((r) => r.choice === "Doesn’t sound like me")
      .length >= 3
  )
    notes.push("Keep the creator’s vocabulary. Remove marketing idioms.");
  for (const trait of traits) {
    const group = votes.flatMap((v) =>
      v.removed?.includes(trait)
        ? [false]
        : v.traits.includes(trait)
          ? [v.choice !== "Less like this"]
          : [],
    );
    const positive = group.filter(Boolean).length;
    const up = positive >= group.length * 0.8;
    if (
      group.length < 3 ||
      (!up && positive > group.length * 0.2) ||
      group.slice(0, 2).some((v) => v !== up)
    )
      continue;
    notes.push(
      (up ? "Prefer " : "Avoid ") +
        trait +
        (trait === "concise body" ? " in the middle." : " in the opening."),
    );
  }
  return notes.slice(0, 3);
}
