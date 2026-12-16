type Topic = { id: string; platform: string; intent: string; title: string };
const themes = (c: Topic) =>
  new Set(
    (c.title.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter(
      (t) =>
        ![
          "that",
          "this",
          "with",
          "from",
          "your",
          "what",
          "when",
          "more",
          "have",
          "about",
          "make",
          "into",
          "they",
          "their",
          "these",
          "will",
        ].includes(t),
    ),
  );
export function preferences(
  all: Topic[],
  marks: Set<string>,
  hidden: string[],
) {
  const saved = new Set([...marks].map((m) => m.slice(0, m.lastIndexOf(":"))));
  const dismissed = new Set(hidden);
  const samples = all
    .filter((c) => saved.has(c.id) || dismissed.has(c.id))
    .map((c) => ({
      ...c,
      words: themes(c),
      weight: dismissed.has(c.id) ? -1 : 1,
    }));
  return new Map(
    all.map((c) => {
      let score = 0;
      const words = themes(c);
      const reasons = new Set<string>();
      for (const s of samples) {
        if (s.id === c.id) continue;
        const common = [...words].find((t) => s.words.has(t));
        if (common) {
          score += 4 * s.weight;
          if (s.weight > 0) reasons.add(common);
        }
        if (c.intent === s.intent) {
          score += 2 * s.weight;
          if (s.weight > 0) reasons.add(s.intent);
        }
        if (c.platform === s.platform) {
          score += s.weight;
          if (s.weight > 0) reasons.add(s.platform);
        }
      }
      return [
        c.id,
        {
          score,
          reason: score > 0 ? [...reasons].slice(0, 3).join(" · ") : "",
        },
      ];
    }),
  );
}
