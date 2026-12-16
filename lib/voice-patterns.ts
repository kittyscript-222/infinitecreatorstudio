export type RevisionPair = { id: string; before: string; after: string };
const count = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const rules = [
  [
    "Keep openings under nine words.",
    (a: string, b: string) => count(a) >= 11 && count(b) <= 8,
  ],
  [
    "Open with a direct question.",
    (a: string, b: string) => !a.includes("?") && b.endsWith("?"),
  ],
  [
    "Prefer statements over questions in the opening.",
    (a: string, b: string) => a.includes("?") && !b.includes("?"),
  ],
  [
    "Lead with a specific number when the source supports it.",
    (a: string, b: string) => !/[0-9]/.test(a) && /[0-9]/.test(b),
  ],
  [
    "Use the reader’s point of view in the opening.",
    (a: string, b: string) => !/\byou(r)?\b/i.test(a) && /\byou(r)?\b/i.test(b),
  ],
  [
    "Start with a first-person observation.",
    (a: string, b: string) => !/^i\b/i.test(a) && /^i\b/i.test(b),
  ],
  [
    "Remove greeting and setup. Start with the first meaningful action.",
    (a: string, b: string) =>
      /^(?:welcome|hey|hello|hi everyone|in this video)\b/i.test(a) &&
      !/^(?:welcome|hey|hello|hi everyone|in this video)\b/i.test(b),
  ],
  [
    "Avoid inflated promises and generic transformation language.",
    (a: string, b: string) =>
      /\b(unlock|elevate|game[ -]changer|revolutionary|ultimate)\b/i.test(a) &&
      !/\b(unlock|elevate|game[ -]changer|revolutionary|ultimate)\b/i.test(b),
  ],
  [
    "Use understated punctuation without exclamation points.",
    (a: string, b: string) => a.includes("!") && !b.includes("!"),
  ],
  [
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
    .flatMap(([note, match]) => {
      const hits = unique.filter((p) => match(p.before.trim(), p.after.trim()));
      return hits.length >= 3 && hits.length * 2 >= unique.length
        ? [
            {
              note,
              count: hits.length,
              total: unique.length,
              ids: hits.slice(0, 3).map((p) => p.id),
            },
          ]
        : [];
    })
    .sort((a, b) => b.count - a.count);
}

// Only fixed descriptions leave this module. Keep raw revisions, IDs and counts private.
export async function learnedOpenings(
  settings: {
    learnEdits: boolean;
    memory: { useAI: boolean; autoOpenings?: boolean } | null;
    avatar?: string | null;
    rewriting?: boolean;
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
  const candidates = voicePatterns(await recent());
  const notes = candidates
    .filter((rule) => rule.count * 2 > rule.total)
    .slice(0, 2)
    .map((rule) => rule.note);
  return notes.length ? notes : undefined;
}
