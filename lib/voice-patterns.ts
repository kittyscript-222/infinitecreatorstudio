import { consensus } from "./edit-consensus";
export type RevisionPair = {
  id: string;
  kind?: string;
  before: string;
  after: string;
};
const count = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const rules = [
  [
    "short",
    "Keep openings under nine words.",
    (a: string, b: string) => count(a) >= 11 && count(b) <= 8,
  ],
  [
    "question",
    "Open with a direct question.",
    (a: string, b: string) => !a.includes("?") && b.endsWith("?"),
  ],
  [
    "statement",
    "Prefer statements over questions in the opening.",
    (a: string, b: string) => a.includes("?") && !b.includes("?"),
  ],
  [
    "number",
    "Lead with a specific number when the source supports it.",
    (a: string, b: string) => !/[0-9]/.test(a) && /[0-9]/.test(b),
  ],
  [
    "reader",
    "Use the reader’s point of view in the opening.",
    (a: string, b: string) => !/\byou(r)?\b/i.test(a) && /\byou(r)?\b/i.test(b),
  ],
  [
    "personal",
    "Start with a first-person observation.",
    (a: string, b: string) => !/^i\b/i.test(a) && /^i\b/i.test(b),
  ],
  [
    "greeting",
    "Remove greeting and setup. Start with the first meaningful action.",
    (a: string, b: string) =>
      /^(?:welcome|hey|hello|hi everyone|in this video)\b/i.test(a) &&
      !/^(?:welcome|hey|hello|hi everyone|in this video)\b/i.test(b),
  ],
  [
    "inflated",
    "Avoid inflated promises and generic transformation language.",
    (a: string, b: string) =>
      /\b(unlock|elevate|game[ -]changer|revolutionary|ultimate)\b/i.test(a) &&
      !/\b(unlock|elevate|game[ -]changer|revolutionary|ultimate)\b/i.test(b),
  ],
  [
    "punctuation",
    "Use understated punctuation without exclamation points.",
    (a: string, b: string) => a.includes("!") && !b.includes("!"),
  ],
  [
    "time",
    "Use a specific time or duration only when it is in the source.",
    (a: string, b: string) =>
      !/\b(minutes?|hours?|days?|weeks?|yesterday|tonight)\b/i.test(a) &&
      /\b(minutes?|hours?|days?|weeks?|yesterday|tonight)\b/i.test(b),
  ],
] as const;
export function voicePatterns(pairs: RevisionPair[]) {
  const unique = [...new Map(pairs.map((p) => [p.id, p])).values()].filter(
    (p) =>
      p.before.trim() && p.after.trim() && p.before.trim() !== p.after.trim(),
  );
  return rules
    .flatMap(([key, note, match]) => {
      const sample = consensus(unique, (p) =>
        match(p.before.trim(), p.after.trim()),
      );
      if (!sample) return [];
      const { hits, total } = sample;
      return hits.length >= 3 && hits.length * 2 >= total
        ? [
            {
              key,
              note,
              count: hits.length,
              total,
              ids: hits.slice(0, 3).map((p) => p.id),
            },
          ]
        : [];
    })
    .sort((a, b) => b.count - a.count);
}

export const openingKeys = ["reel", "carousel"].flatMap((kind) =>
  rules.map(([key, note]) => ({ key: kind + "." + key, note, kind })),
);
export function formatPatterns(pairs: RevisionPair[], muted: string[] = []) {
  return ["reel", "carousel"].flatMap((kind) =>
    voicePatterns(pairs.filter((p) => p.kind === kind)).map((rule) => ({
      ...rule,
      kind,
      muted: muted.includes(kind + "." + rule.key),
    })),
  );
}
// Only fixed descriptions leave this module. Keep raw revisions, IDs and counts private.
export async function learnedOpenings(
  settings: {
    learnEdits: boolean;
    memory: {
      useAI: boolean;
      autoOpenings?: boolean;
      ignoredOpenings?: string[];
    } | null;
    avatar?: string | null;
    rewriting?: boolean;
    kind?: string;
  },
  recent: () => Promise<RevisionPair[]>,
) {
  if (
    !settings.learnEdits ||
    !settings.memory?.useAI ||
    !settings.memory.autoOpenings ||
    settings.avatar ||
    settings.rewriting
  )
    return;
  const pairs = await recent();
  const ignored = settings.memory.ignoredOpenings ?? [];
  const candidates = voicePatterns(
    settings.kind ? pairs.filter((p) => p.kind === settings.kind) : pairs,
  ).filter((rule) => !ignored.includes(settings.kind + "." + rule.key));
  const notes = candidates
    .filter((rule) => rule.count * 2 > rule.total)
    .slice(0, 2)
    .map((rule) => rule.note);
  return notes.length ? notes : undefined;
}

// Performance suggestions are experiments. Never send the writer two
// opposing directions or reintroduce a muted technique as an experiment.
export function compatibleExperiment<T extends { opening: string }>(
  test: T | undefined,
  kind: string,
  learned: string[] = [],
  muted: string[] = [],
) {
  if (!test) return;
  const positive: Record<string, string> = {
    "try question": "question",
    "avoid question": "statement",
    "try first-person opening": "personal",
    "try short opening": "short",
    "try specific number": "number",
  };
  const opposite: Record<string, string> = {
    "try question": "statement",
    "avoid question": "question",
    "avoid first-person opening": "personal",
    "avoid short opening": "short",
    "avoid specific number": "number",
  };
  const proposal = positive[test.opening];
  if (proposal && muted.includes(kind + "." + proposal)) return;
  if (
    rules.some(
      ([key, note]) => key === opposite[test.opening] && learned.includes(note),
    )
  )
    return;
  return test;
}
