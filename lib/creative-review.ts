import { compareRates } from "./contrast";
import type { Post } from "./week";
import type { Brain } from "./intelligence";
import { rate } from "./calendar";
const median = (values: number[]) => {
  values.sort((a, b) => a - b);
  return (
    (values[Math.floor(values.length / 2)] +
      values[Math.floor((values.length - 1) / 2)]) /
    2
  );
};
export function comparisons(posts: Post[], goal: Brain["goal"], now: Date) {
  const groups = new Map<string, Post[]>();
  for (const post of new Map(posts.map((p) => [p.id, p])).values()) {
    const age = (+now - +post.published) / 86400000;
    if (!(age >= 1 && age <= 90 && post.reach >= 100 && post.title.trim()))
      continue;
    const label = post.platform + " · " + post.format;
    const group = groups.get(label) ?? [];
    group.push(post);
    groups.set(label, group);
  }
  const metric = (p: Post) =>
    goal === "Engagement"
      ? rate(p)
      : (100 * (goal === "Shares" ? p.shares : p.saves)) / p.reach;
  return [...groups]
    .flatMap(([label, rows]) =>
      [
        { name: "a question", match: /\?/ },
        { name: "a number", match: /\d/ },
      ].flatMap(({ name, match }) => {
        const withTrait = rows.filter((p) => match.test(p.title));
        const without = rows.filter((p) => !match.test(p.title));
        if (Math.min(withTrait.length, without.length) < 3) return [];
        const readings = (rows: Post[]) =>
          rows.map((p) => ({ at: +p.published, value: metric(p) }));
        const a = median(withTrait.map(metric)),
          b = median(without.map(metric));
        const example = (a > b ? withTrait : without).sort(
          (x, y) => metric(y) - metric(x),
        )[0];
        return [
          {
            name,
            label,
            a,
            b,
            status: compareRates(readings(withTrait), readings(without)).status,
            withCount: withTrait.length,
            withoutCount: without.length,
            id: example.id,
          },
        ];
      }),
    )
    .sort(
      (a, b) => b.withCount + b.withoutCount - a.withCount - a.withoutCount,
    );
}

export function overlaps(transcripts: string[]) {
  const sets = transcripts.map((t) => {
    const words = t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    return new Set(words.slice(1).map((word, i) => words[i] + " " + word));
  });
  const pairs: { first: number; second: number; percent: number }[] = [];
  sets.forEach((current, second) => {
    if (current.size < 7) return;
    for (let first = 0; first < second; first++) {
      const prior = sets[first];
      if (prior.size < 7) continue;
      const common = [...current].filter((pair) => prior.has(pair)).length;
      const coverage = common / Math.min(current.size, prior.size);
      if (coverage >= 0.72)
        pairs.push({ first, second, percent: Math.round(100 * coverage) });
    }
  });
  return pairs;
}
