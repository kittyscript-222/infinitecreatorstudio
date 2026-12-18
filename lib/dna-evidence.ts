import { compareRates } from "./contrast";
import type { Post } from "./week";
import { rate } from "./calendar";
import type { Brain, Outcomes } from "./intelligence";
import { features, type Format } from "./creative-dna";
const day = 86400000;
// Evaluate one signal on later publications only. Separate platform, medium and age.
// This is a retrospective test with current engagement totals, not a live forecast.
export function performanceEvidence(
  posts: Post[],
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
  let correct = 0,
    total = 0;
  for (let i = 8; i < rows.length; i++) {
    const post = rows[i];
    const earlier = rows
      .slice(0, i)
      .filter((p) => +p.published <= +post.published - day);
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
  return {
    tested: tested[0],
    total,
    correct,
    size: rows.length,
    tracked: results.length,
    ...totals,
  };
}
