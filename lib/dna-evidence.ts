import { compareRates } from "./contrast";
import type { Post } from "./week";
import { rate } from "./calendar";
import type { Brain, Outcomes } from "./intelligence";
import { features, type Format } from "./creative-dna";
const day = 86400000;
// Evaluate one signal on later publications only. Separate platform, medium and age.
// This is a retrospective test with current engagement totals, not a live forecast.
export function performanceEvidence(
  posts: (Post & { updatedAt?: Date })[],
  goal: Brain["goal"],
  now: Date,
  kind: Format,
  network: string,
  outcomes?: Outcomes,
) {
  const metric = (p: Post) =>
    goal === "Engagement"
      ? rate(p)
      : (100 * (goal === "Saves" ? p.saves : p.shares)) / p.reach;
  const rows = [...new Map(posts.map((p) => [p.id, p])).values()]
    .filter(
      (p) =>
        p.format.toLowerCase() === kind &&
        p.platform === network &&
        p.reach >= 100 &&
        +now - +p.published >= day &&
        +now - +p.published <= 90 * day &&
        p.title.trim(),
    )
    .sort((a, b) => +a.published - +b.published);
  const results = rows.flatMap((r) =>
    outcomes?.[r.id] ? [outcomes[r.id]] : [],
  );
  const totals = results.reduce(
    (n, x) => ({
      bookings: n.bookings + x.bookings,
      leads: n.leads + x.leads,
      revenue: n.revenue + x.external,
    }),
    { bookings: 0, leads: 0, revenue: 0 },
  );
  const groups = (sample: Post[], match: (s: string) => boolean) => {
    const read = (p: Post) => ({ at: +p.published, value: metric(p) });
    const a = sample.filter((p) => match(p.title)).map(read),
      b = sample.filter((p) => !match(p.title)).map(read);
    if (Math.min(a.length, b.length) < 4) return;
    return compareRates(a, b);
  };
  const dimensions = ["short", "question", "number", "direct"] as const;
  const tested = dimensions
    .flatMap((id) => {
      const f = features[id],
        trend = groups(rows, f.match);
      if (!trend || trend.status !== "repeated") return [];
      return [
        { id, title: f.label, advice: trend.include ? f.yes : f.no, ...trend },
      ];
    })
    .sort((a, b) => b.floor - a.floor);
  // Retrospective comparisons can use current totals. Automated advice needs
  // evidence that was actually available before each later publication.
  const checks: boolean[] = [];
  let correct = 0,
    total = 0;
  for (let i = 8; i < rows.length; i++) {
    const post = rows[i];
    const earlier = rows
      .slice(0, i)
      .filter((p) => +p.published <= +post.published - day);
    const known = earlier.filter(
      (p) =>
        p.updatedAt &&
        +p.updatedAt < +post.published &&
        +p.updatedAt >= +p.published + day,
    );
    const pick = tested[0];
    if (
      pick &&
      known.length >= 8 &&
      post.updatedAt &&
      +post.updatedAt <= +now &&
      +post.updatedAt >= +post.published + day
    ) {
      const leader = dimensions
        .flatMap((id) => {
          const signal = groups(known, features[id].match);
          return signal?.status === "repeated" ? [{ id, ...signal }] : [];
        })
        .sort((a, b) => b.floor - a.floor)[0];
      if (leader?.id === pick.id && leader.include === pick.include) {
        const sorted = known.map(metric).sort((a, b) => a - b);
        const midpoint =
          (sorted[Math.floor((known.length - 1) / 2)] +
            sorted[Math.floor(known.length / 2)]) /
          2;
        if (metric(post) !== midpoint)
          checks.push(
            (features[pick.id].match(post.title) === pick.include) ===
              metric(post) > midpoint,
          );
      }
    }
    const best = dimensions
      .flatMap((id) => {
        const trend = groups(earlier, features[id].match);
        return trend && trend.floor >= 0.05 ? [{ id, ...trend }] : [];
      })
      .sort((a, b) => b.floor - a.floor)[0];
    if (!best) continue;
    const baseline = earlier.map(metric).sort((a, b) => a - b);
    const median =
      (baseline[Math.floor((baseline.length - 1) / 2)] +
        baseline[Math.floor(baseline.length / 2)]) /
      2;
    if (metric(post) === median) continue;
    total++;
    if (
      (features[best.id].match(post.title) === best.include) ===
      metric(post) > median
    )
      correct++;
  }
  const validation = validatePattern(checks);
  return {
    validation,
    recommendation: validation.ready ? tested[0] : undefined,
    tested: tested[0],
    total,
    correct,
    size: rows.length,
    tracked: results.length,
    ...totals,
  };
}

export function validatePattern(checks: boolean[]) {
  const window = checks.slice(-24);
  const hits = window.filter(Boolean).length;
  const recent = window.slice(-4).filter(Boolean).length;
  // Lower 95% Wilson bound. Abstain if performance has recently reversed.
  const n = window.length,
    z = 1.96,
    rate = n ? hits / n : 0;
  const lower = n
    ? (rate +
        (z * z) / (2 * n) -
        z * Math.sqrt((rate * (1 - rate) + (z * z) / (4 * n)) / n)) /
      (1 + (z * z) / n)
    : 0;
  return {
    hits,
    count: n,
    recent,
    ready: n >= 8 && lower > 0.5 && recent >= 3,
  };
}
