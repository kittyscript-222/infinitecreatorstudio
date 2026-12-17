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
  profile?: { winners: string[]; pillars: string[]; offerNames: string[] },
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
  const pools = (
    [
      ["Strong post", profile?.winners, 4],
      ["Content pillar", profile?.pillars, 3],
      ["Offer", profile?.offerNames, 2],
    ] as const
  ).map(([label, entries, weight]) => ({
    label,
    weight,
    words: themes({
      id: "",
      platform: "",
      intent: "",
      title: entries?.join(" ") ?? "",
    }),
  }));
  return new Map(
    all.map((c) => {
      let score = 0;
      const words = themes(c);
      const fit: string[] = [];
      for (const pool of pools) {
        const term = [...words].find((t) => pool.words.has(t));
        if (term) {
          fit.push(pool.label + " match · " + term);
          score += pool.weight;
        }
      }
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
          fit,
          score,
          reason: score > 0 ? [...reasons].slice(0, 3).join(" · ") : "",
        },
      ];
    }),
  );
}

// Store only the IDs of the opening cards. A complete pass through the pool
// precedes repeats, even when a single topic has the strongest profile match.
export function discoveryOrder(
  pool: (Topic & { date?: string })[],
  history: string[],
  marks: Set<string>,
  hidden: string[],
  profile: { winners: string[]; pillars: string[]; offerNames: string[] },
) {
  const scores = preferences(pool, marks, hidden, profile);
  const saved = new Set([...marks].map((m) => m.split(":")[0]));
  const seen = new Map(history.map((id, i) => [id, i]));
  const queue = pool.filter((c) => !hidden.includes(c.id));
  const rank = (c: (typeof pool)[number]) =>
    (scores.get(c.id)?.score ?? 0) + (c.id.startsWith("angle-") ? 2 : 0);
  const result: string[] = [];
  const topics = new Set<string>();
  const angles = new Set<string>();
  function repeated(c: Topic) {
    if (!c.id.startsWith("angle-")) return 0;
    const [, angle, topic] = c.id.split("-");
    return Number(topics.has(topic)) + Number(angles.has(angle));
  }
  // A narrow filter can leave fewer than six cards. Move a partial group
  // to the back so the next refresh can still change the first result.
  const limit = Math.min(6, Math.ceil(queue.length / 2));
  for (let i = 0; i < limit; i++) {
    queue.sort(
      (a, b) =>
        (seen.get(a.id) ?? -1) - (seen.get(b.id) ?? -1) ||
        Number(saved.has(a.id)) - Number(saved.has(b.id)) ||
        Number(!!b.date) - Number(!!a.date) ||
        repeated(a) - repeated(b) ||
        rank(b) - rank(a),
    );
    const next = queue.shift()!;
    result.push(next.id);
    if (next.id.startsWith("angle-")) {
      const [, angle, topic] = next.id.split("-");
      topics.add(topic);
      angles.add(angle);
    }
  }
  const prior = history.filter(
    (id) => pool.some((c) => c.id === id) && !result.includes(id),
  );
  return {
    order: [...result, ...queue.map((c) => c.id)],
    history: [...prior, ...result],
  };
}
