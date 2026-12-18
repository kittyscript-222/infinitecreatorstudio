import { affinity, metric } from "./editorial-lab";
import type { Post } from "./week";
import type { Objective } from "./director";

// Number swaps and punctuation changes do not make a new topic.
export function similarTopic(a: string, b: string) {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[\p{N}\p{P}\p{S}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const x = normalize(a),
    y = normalize(b);
  if (x && x === y) return true;
  const { common, score } = affinity(x, y);
  return common.length >= 2 && score >= 0.55;
}

const median = (values: number[]) => {
  const sorted = values.slice().sort((a, b) => a - b);
  return (
    (sorted[Math.floor((sorted.length - 1) / 2)] +
      sorted[Math.floor(sorted.length / 2)]) /
    2
  );
};

export function topicSignal(
  history: Post[],
  idea: { title: string; platform: string },
  goal: Objective,
  now: Date,
) {
  const rows = history.filter(
    (p) =>
      p.platform === idea.platform &&
      +p.published <= +now &&
      +p.published >= +now - 90 * 86400000,
  );
  const matches = new Set(
    rows.filter((p) => similarTopic(p.title, idea.title)),
  );
  const recent = [...matches].filter(
    (p) => +p.published >= +now - 14 * 86400000,
  );
  const eligible = rows.filter(
    (p) => p.reach >= 100 && +p.published <= +now - 86400000,
  );
  const evidence = [];
  for (const format of new Set(eligible.map((p) => p.format))) {
    const group = eligible.filter((p) => p.format === format);
    const topic = group
      .filter((p) => matches.has(p))
      .map((p) => metric(p, goal));
    const rest = group
      .filter((p) => !matches.has(p))
      .map((p) => metric(p, goal));
    if (topic.length < 3 || rest.length < 5) continue;
    const typical = median(topic),
      baseline = median(rest);
    // A recommendation has to survive removing the strongest example
    // and the weakest comparison, or vice versa.
    const higher = typical > baseline;
    const high = (higher ? topic : rest).slice().sort((a, b) => a - b);
    const low = (higher ? rest : topic).slice().sort((a, b) => a - b);
    if (
      median(high.slice(0, -1)) - median(low.slice(1)) <
      Math.max(0.1, baseline * 0.15)
    )
      continue;
    evidence.push({
      format,
      n: topic.length,
      m: rest.length,
      typical,
      baseline,
      higher,
    });
  }
  const best = evidence.sort((a, b) => b.n - a.n || b.m - a.m)[0];
  return {
    recent: recent.length,
    example: recent[0]?.title,
    evidence: best,
    // Mixed results are useful context, but never a directional boost.
    weight:
      !best || evidence.some((e) => e.higher !== best.higher)
        ? 0
        : best.higher
          ? 1.25
          : -1.25,
  };
}

// Missing attribution is unknown. Limit the influence of any one successful post.
export function businessSignal(
  posts: Post[],
  idea: { title: string; platform: string },
  now: Date,
  results: Record<
    string,
    { leads: number; bookings: number; external: number }
  >,
  paid: Set<string>,
) {
  const matches = posts.filter(
    (p) =>
      p.platform === idea.platform &&
      +p.published <= +now - 86400000 &&
      +p.published >= +now - 90 * 86400000 &&
      similarTopic(p.title, idea.title),
  );
  const distinct = [...new Map(matches.map((p) => [p.id, p])).values()];
  const count = distinct.filter(
    (p) =>
      paid.has(p.id) ||
      results[p.id]?.external > 0 ||
      results[p.id]?.bookings > 0,
  ).length;
  const leads = distinct.filter((p) => results[p.id]?.leads > 0).length;
  const signal = count >= 2 ? "bookings or sales" : leads >= 2 ? "leads" : null;
  if (!signal) return { weight: 0, reason: "" };
  return {
    weight: count >= 2 ? 3 : 1.5,
    reason:
      "You recorded " +
      signal +
      " for " +
      (count >= 2 ? count : leads) +
      " of " +
      distinct.length +
      " posts on this topic in the last 90 days. Check the same outcome on this post.",
  };
}
