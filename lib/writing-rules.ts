import { z } from "zod";
import type { Draft } from "./ai/model";
import { lint } from "./ai/lint";
import type { CopyEdit } from "./creative-memory";

const clean = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .toLowerCase();
const tokens = (s: string) => clean(s).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const key = (s: string) => " " + tokens(s).join(" ") + " ";
export const writingRules = z.object({
  hook: z.number().int().min(3).max(11).default(11),
  banned: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(80)
        .refine((s) => !s.includes("\0") && tokens(s).length > 0),
    )
    .max(30)
    .default([]),
  noTags: z.boolean().default(false),
  noEmoji: z.boolean().default(false),
  salesAction: z.boolean().default(false),
  noTestimonials: z.boolean().default(false),
});
export type Rules = z.output<typeof writingRules>;
export const standard = writingRules.parse({});
export type Copy = Pick<
  Draft,
  "kind" | "lines" | "caption" | "intent" | "variants"
>;
export const testimonial =
  /\b(?:(?:my|our|a|one|the)\s+)?(?:customers?|clients?|students?|buyers?)\s+(?:once\s+)?(?:said|says?|wrote|told (?:me|us)|reported|shared|texted|emailed|replied|commented|messaged|reviewed)\b|\btestimonial\s*[:“"]/i;
export function violations(d: Copy, r: Rules, alternates = false) {
  const flags: { line: number; field: string; advice: string }[] = [];
  if (d.kind !== "reel" && d.kind !== "carousel") return flags;
  const terms = r.banned.map((word) => [key(word), word] as const);
  const parts = [...d.lines, d.caption, ...(alternates ? d.variants : [])];

  parts.forEach((s, line) => {
    if (line > d.lines.length && s === d.lines[0]) return;
    const hook = line === 0 || line > d.lines.length;
    const field =
      line === 0
        ? "Opening"
        : line === d.lines.length
          ? "Caption"
          : hook
            ? "Alternate opening"
            : (d.kind === "reel" ? "Beat " : "Slide ") + (line + 1);
    const add = (advice: string) => flags.push({ line, field, advice });
    if (hook && s.trim().split(/\s+/).length > r.hook)
      add("Shorten to " + r.hook + " words or fewer.");
    const normalized = key(s);
    for (const [pattern, word] of terms)
      if (normalized.includes(pattern)) add("Remove “" + word + "”.");
    if (
      r.noEmoji &&
      /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(s)
    )
      add("Remove the emoji.");
    if (r.noTags && /#[\p{L}\p{N}_]/u.test(clean(s)))
      add("Remove the hashtag.");
    if (r.noTestimonials && testimonial.test(clean(s)))
      add("Remove the customer attribution.");
    const issue = lint(clean(s));
    if (issue) add(issue);
  });
  if (
    r.salesAction &&
    d.intent === "Sell" &&
    !/\b(book|visit|join|reply|email|link|comment|message|dm|apply|buy|order|start|try|shop|schedule|sign up|register|subscribe)\b/i.test(
      (d.lines.at(-1) ?? "") + " " + d.caption,
    )
  )
    flags.push({
      line: d.lines.length,
      field: "Caption",
      advice:
        "Add a concrete next step such as book, reply or join to the close or caption.",
    });
  return flags;
}
export function ruleIssue(d: Copy, r: Rules, alternates = false) {
  const f = violations(d, r, alternates)[0];
  return f ? f.field + " · " + f.advice : "";
}
export class QualityBlock extends Error {}
export type CheckResult = {
  result: "passed" | "repaired" | "blocked";
  reason: "none" | "format" | "rules" | "writing" | "evidence";
};

// Infer candidates locally. A manager must inspect and accept a proposed exclusion.
export function cuts(edits: CopyEdit[], banned: string[]) {
  const examples = [...new Map(edits.map((e) => [e.id, e])).values()].map(
    (e) => ({
      id: e.id,
      before: [...e.original, e.captionBefore],
      after: [...e.revised, e.captionAfter],
    }),
  );
  const counts = new Map<string, { seen: number; ids: string[] }>();
  for (const e of examples) {
    const after = key(e.after.join(" "));
    const phrases = new Set<string>();
    for (const original of e.before) {
      const words = tokens(original);
      for (let n = 2; n <= 4; n++)
        for (let i = 0; i <= words.length - n; i++) {
          const phrase = words.slice(i, i + n).join(" ");
          if (
            phrase.length >= 9 &&
            phrase.length <= 60 &&
            !/\p{N}/u.test(phrase)
          )
            phrases.add(phrase);
        }
    }
    for (const phrase of phrases) {
      const row = counts.get(phrase) ?? { seen: 0, ids: [] };
      row.seen++;
      if (!after.includes(" " + phrase + " ")) row.ids.push(e.id);
      counts.set(phrase, row);
    }
  }
  const selected: { phrase: string; seen: number; ids: string[] }[] = [];
  for (const [phrase, row] of [...counts]
    .filter(([, r]) => r.ids.length >= 3 && r.ids.length * 3 >= r.seen * 2)
    .sort(
      ([a, x], [b, y]) => y.ids.length - x.ids.length || b.length - a.length,
    )) {
    if (
      [...banned, ...selected.map((v) => v.phrase)].some(
        (s) => key(s).includes(key(phrase)) || key(phrase).includes(key(s)),
      )
    )
      continue;
    if (selected.some((s) => s.ids.join() === row.ids.join())) continue;
    selected.push({ phrase, ...row });
    if (selected.length === 4) break;
  }
  return selected;
}
