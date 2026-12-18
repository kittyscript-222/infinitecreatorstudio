import { z } from "zod";
import type { CopyEdit } from "./creative-memory";
import type { Draft } from "./ai/model";
import { keepOpening } from "./creative-transfer";

export const formats = ["reel", "carousel"] as const;
export type Format = (typeof formats)[number];
const words = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
export const normalized = (s: string) => words(s).join(" ");
const text = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .refine((s) => !s.includes("\0") && !!normalized(s));
const hook = text(240).refine((s) => !/[\n\r]/.test(s));
const kind = z.enum(formats);
export const reasons = {
  vague: "Start with a concrete detail from the brief.",
  salesy: "Avoid urgency and pressure in the opening.",
  long: "Use a shorter first line.",
  voice: "Use conversational language and avoid clichés.",
  claims: "Avoid promises and unsupported results.",
};
export const toneHints = {
  wit: "Use dry humor rooted in a concrete observation. Skip forced punchlines.",
  warmth: "Write warmly, as if speaking to a colleague who knows the context.",
  energy: "Use lively verbs and short, spoken beats.",
  quiet: "Keep the emotion understated. Let a small detail do the work.",
  specificity: "Favor tangible details over broad claims.",
};
const vote = z.object({
  kind,
  chosen: hook,
  other: hook,
  tone: z.enum(["wit", "warmth", "energy", "quiet", "specificity"]).optional(),
});
const rejected = z.object({
  kind,
  opening: hook,
  reason: z.enum(["vague", "salesy", "long", "voice", "claims"]),
});
export const reference = z.object({
  kind,
  title: text(60),
  body: text(1200).refine((s) => words(s).length >= 8),
});
export const dimensions = [
  "short",
  "question",
  "personal",
  "direct",
  "number",
  "scene",
  "conversational",
  "urgent",
] as const;
export type Dimension = (typeof dimensions)[number];
export const features: Record<
  Dimension,
  { label: string; yes: string; no: string; match: (s: string) => boolean }
> = {
  short: {
    label: "Short openings",
    yes: "Use seven words or fewer.",
    no: "Use eight to eleven words.",
    match: (s) => s.trim().split(/\s+/).length <= 7,
  },
  question: {
    label: "Questions",
    yes: "Ask a question.",
    no: "Use a statement.",
    match: (s) => /[?？]/.test(s),
  },
  personal: {
    label: "First person",
    yes: "Use first person only for a supplied experience.",
    no: "Avoid first person.",
    match: (s) => /\b(i|me|my|we|our)\b/i.test(s),
  },
  direct: {
    label: "Speaking to the reader",
    yes: "Address the reader directly.",
    no: "Avoid second person.",
    match: (s) => /\byou(r|rs)?\b/i.test(s),
  },
  number: {
    label: "Numbers",
    yes: "Use an available number from the brief.",
    no: "Avoid digits.",
    match: (s) => /\p{N}/u.test(s),
  },
  scene: {
    label: "Time and place",
    yes: "Start with a real time or place from the brief.",
    no: "Lead with the idea before the setting.",
    match: (s) =>
      /\b(yesterday|today|tonight|morning|home|office|kitchen|last (week|night)|at \d+|on (monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i.test(
        s,
      ),
  },
  conversational: {
    label: "Contractions",
    yes: "Use a natural contraction.",
    no: "Use full words.",
    match: (s) => /\w['’](s|ve|d|ll|re|m|t)\b/i.test(s),
  },
  urgent: {
    label: "Urgency",
    yes: "Lead with a timely reason grounded in the brief.",
    no: "Avoid pressure and urgency.",
    match: (s) =>
      /\b(now|immediately|hurry|last chance|before it.s too late|urgent)\b/i.test(
        s,
      ),
  },
};
const pin = z.object({
  kind,
  feature: z.enum(dimensions),
  mode: z.enum(["yes", "no", "ignore"]),
});
export const dnaSchema = z
  .object({
    enabled: z.boolean().default(false),
    audience: z.boolean().default(false),
    outcomes: z.boolean().default(false),
    votes: z.array(vote).max(36).default([]),
    rejects: z.array(rejected).max(18).default([]),
    references: z.array(reference).max(6).default([]),
    pins: z.array(pin).max(16).default([]),
  })
  .superRefine((v, ctx) => {
    const unique = (keys: string[]) => {
      if (new Set(keys).size !== keys.length)
        ctx.addIssue({
          code: "custom",
          message: "Duplicate training example.",
        });
    };
    unique(v.votes.map(pairKey));
    unique(v.pins.map((p) => p.kind + p.feature));
    unique(v.rejects.map((r) => r.kind + normalized(r.opening)));
    unique(v.references.map((r) => r.kind + normalized(r.body)));
    if (v.votes.some((v) => normalized(v.chosen) === normalized(v.other)))
      ctx.addIssue({
        code: "custom",
        message: "Choose two different openings.",
      });
  });
export type DNA = z.infer<typeof dnaSchema>;
export type Pair = z.infer<typeof vote>;
export function pairKey(p: Pair) {
  return JSON.stringify([
    p.kind,
    ...[normalized(p.chosen), normalized(p.other)].sort(),
  ]);
}
export function analyzeReference(body: string) {
  const lines = body
    .trim()
    .split(/\n+|(?<=[?!.])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const first = lines[0] ?? "";
  return {
    first,
    traits: dimensions.filter((k) => features[k].match(first)),
    mean: Math.round(words(body).length / Math.max(1, lines.length)),
    lines: lines.length,
    close: lines.at(-1)?.endsWith("?")
      ? "question"
      : /\b(save|reply|share|book|join|comment|follow)\b/i.test(
            lines.at(-1) ?? "",
          )
        ? "action"
        : "statement",
  };
}
export type ExampleEdit = CopyEdit & {
  steps?: { opening: string; captionWords: number; version: number }[];
};
export function fingerprint(dna: DNA, kind: Format, history: ExampleEdit[]) {
  const edits = Array.from(
    new Map(
      history.filter((e) => e.kind === kind).map((e) => [e.id, e]),
    ).values(),
  );
  const votes = dna.votes.filter((p) => p.kind === kind);
  const toneVotes = votes.filter((v) => v.tone);
  const tone = Object.entries(toneHints).find(([key]) => {
    const choices = toneVotes.filter((v) => v.tone === key);
    const distinct = new Set(choices.map((v) => normalized(v.chosen))).size;
    return distinct >= 3 && choices.length * 4 >= toneVotes.length * 3;
  })?.[1];
  const refs = dna.references
    .filter((r) => r.kind === kind)
    .map((r) => analyzeReference(r.body));
  const rejects = dna.rejects.filter((r) => r.kind === kind);
  const spans = dimensions.map((feature) => {
    const f = features[feature],
      pin = dna.pins.find(
        (p) => p.kind === kind && p.feature === feature,
      )?.mode;
    // Each document gets at most one vote. Reversals and layout saves do not add evidence.
    const choices = votes
      .filter((p) => f.match(p.chosen) !== f.match(p.other))
      .map((p) => f.match(p.chosen));
    const changes = edits.flatMap((e) => {
      const initial = f.match(e.original[0]),
        final = f.match(e.revised[0]);
      // Wavering between styles is weak evidence. Discount a change if
      // a writer reverted it and tried again within this draft.
      const states = [
        initial,
        ...(e.steps ?? []).map((step) => f.match(step.opening)),
        final,
      ];
      const flips = states.slice(1).filter((s, i) => s !== states[i]).length;
      return flips === 1 ? [final] : [];
    });
    const inspiration = refs.filter((r) => r.traits.includes(feature)).length;
    const positive =
      choices.filter(Boolean).length + changes.filter(Boolean).length;
    const count = changes.length + choices.length;
    const lean =
      count >= 3 && Math.max(positive, count - positive) * 4 >= count * 3
        ? positive * 2 > count
        : undefined;
    const inferred =
      lean ??
      (!count && inspiration >= 2 && inspiration === refs.length
        ? true
        : undefined);
    const value = pin
      ? pin === "ignore"
        ? undefined
        : pin === "yes"
      : inferred;
    return {
      feature,
      pin,
      value,
      positive,
      count,
      inspiration,
      changes: changes.length,
      advice: value === undefined ? undefined : value ? f.yes : f.no,
    };
  });
  const bodies = edits
    .map((e) => e.revised.slice(1, -1).map((s) => words(s).length))
    .flat();
  const median = (v: number[]) =>
    v.length ? v.sort((a, b) => a - b)[Math.floor((v.length - 1) / 2)] : 0;
  const cadence =
    edits.length >= 3 && bodies.length
      ? median(bodies)
      : refs.length >= 2
        ? median(refs.map((r) => r.mean))
        : 0;
  const captions =
    edits.length >= 3
      ? median(edits.map((e) => words(e.captionAfter).length))
      : 0;
  return {
    spans,
    tone,
    cadence,
    captions,
    edits: edits.length,
    votes: votes.length,
    rejects,
    refs,
  };
}
export type Fingerprint = ReturnType<typeof fingerprint>;
export function styleScore(p: Fingerprint, s: string) {
  return p.spans.reduce(
    (n, v) =>
      v.value === undefined
        ? n
        : n +
          (features[v.feature].match(s) === v.value ? 1 : -1) *
            (v.pin ? 18 : v.count ? 2 : 1),
    0,
  );
}
// Predict each later decision using only earlier, distinct comparisons.
// No current settings or future edits are allowed to leak into this replay.
export function evaluateChoices(votes: Pair[], kind: Format) {
  const seen = new Set<string>();
  const prior: Pair[] = [];
  let correct = 0,
    decided = 0;
  for (const v of votes.filter((v) => v.kind === kind)) {
    if (seen.has(normalized(v.chosen)) || seen.has(normalized(v.other)))
      continue;
    const fp = fingerprint(dnaSchema.parse({ votes: prior }), kind, []);
    const diff = styleScore(fp, v.chosen) - styleScore(fp, v.other);
    if (diff !== 0) {
      decided++;
      if (diff > 0) correct++;
    }
    seen.add(normalized(v.chosen));
    seen.add(normalized(v.other));
    prior.push(v);
  }
  return { correct, decided, total: prior.length };
}
export type Themes = { price: number; timing: number; fit: number };
export function commonQuestion(counts?: Themes) {
  if (!counts) return;
  const topics = (
    [
      ["price", "price and what is included"],
      ["timing", "start dates and time to results"],
      ["fit", "who the offer suits"],
    ] as const
  )
    .filter(([k]) => counts[k] >= 3)
    .sort(([a], [b]) => counts[b] - counts[a]);
  if (topics.length) return { name: topics[0][1], count: counts[topics[0][0]] };
}
export function guidanceFor(
  p: Fingerprint,
  question?: string,
  performance?: string,
) {
  const opening = p.spans
    .filter((s) => s.advice)
    .sort((a, b) => Number(!!b.pin) - Number(!!a.pin))
    .map((v) => v.advice);
  const avoid = [...new Set(p.rejects.map((r) => reasons[r.reason]))];
  if (
    !p.tone &&
    !opening.length &&
    !avoid.length &&
    !p.cadence &&
    !p.captions &&
    !question &&
    !performance &&
    !p.refs.length
  )
    return;
  return {
    opening,
    tone: p.tone,
    avoid,
    wordsPerBeat: p.cadence || undefined,
    captionWords: p.captions || undefined,
    question,
    performance,
    reference: p.refs.length
      ? { close: p.refs.at(-1)?.close, averageWords: p.refs.at(-1)?.mean }
      : undefined,
  };
}
export type ReviewMemory = { profile: Fingerprint; references: string[] };
export function reviewPersonalized(d: Draft, review: ReviewMemory) {
  const { profile: p, references } = review;
  const lines = [...d.lines, d.caption, ...d.variants];
  const banned = new Set(p.rejects.map((r) => normalized(r.opening)));
  if ([d.lines[0], ...d.variants].some((s) => banned.has(normalized(s))))
    return "Write different hooks. An opening repeats a previously rejected line.";
  const shingles = new Set<string>();
  for (const s of references) {
    const w = words(s);
    for (let i = 0; i + 8 <= w.length; i++)
      shingles.add(w.slice(i, i + 8).join(" "));
  }
  const texts = [d.lines.join(" "), ...lines];
  if (
    shingles.size &&
    texts.some((s) => {
      const w = words(s);
      return w.some(
        (_, i) =>
          i + 8 <= w.length && shingles.has(w.slice(i, i + 8).join(" ")),
      );
    })
  )
    return "Use original wording. Eight consecutive words repeat an inspiration example.";
  return "";
}
export function selectOpening(d: Draft, p: Fingerprint) {
  const ranked = d.variants
    .map((h) => ({ h, score: styleScore(p, h) }))
    .sort((a, b) => b.score - a.score);
  const next = keepOpening(d, ranked[0].h);
  return { ...next, variants: ranked.map((r) => r.h) };
}
