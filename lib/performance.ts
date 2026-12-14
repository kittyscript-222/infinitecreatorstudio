import { rate } from "./calendar";

type Post = Parameters<typeof rate>[0] & { id: string };
export const signals = ["likes", "comments", "saves", "shares"] as const;
const strengths = {
  likes: "The post drew more quick reactions than usual.",
  comments: "People were more inclined to join the conversation.",
  saves: "Readers were more likely to keep this for later.",
  shares: "People were more likely to pass this on.",
};
const limits = {
  likes: "Fewer people reacted with a like relative to reach.",
  comments: "This post drew fewer comments for its reach.",
  saves: "Fewer readers found a reason to bookmark this.",
  shares: "This post was less likely to be passed along.",
};
const experiments = {
  likes:
    "Lead with the payoff in the first line. Keep the topic and format the same and compare likes.",
  comments:
    "Close with one specific question people can answer from experience. Compare comment rates.",
  saves:
    "Turn the takeaway into a short checklist people can come back to. Compare saves.",
  shares:
    "Try an opening that names someone who would find the post useful. Compare shares.",
};
export const interactions = (post: Post) =>
  signals.reduce((n, key) => n + post[key], 0);
export function rankPosts<T extends Post>(rows: T[]) {
  const posts = rows
    .filter((r) => r.reach > 0)
    .sort(
      (a, b) =>
        rate(b) - rate(a) ||
        +b.published - +a.published ||
        a.id.localeCompare(b.id),
    );
  const reach = posts.reduce((sum, p) => sum + p.reach, 0);
  const totals = signals.map((key) => posts.reduce((n, p) => n + p[key], 0));
  const total = totals.reduce((a, b) => a + b, 0);
  const average = reach ? total / reach : 0;
  let rank = 0;
  const ranked = posts.map((post, i) => {
    const engagement = rate(post),
      count = interactions(post),
      others = reach - post.reach;
    if (!i || rate(posts[i - 1]) !== engagement) rank = i + 1;
    const score = average
      ? Math.min(
          10,
          Math.max(1, Math.round((5 * engagement) / (100 * average))),
        )
      : 1;
    const comparison = signals
      .map((key, j) => {
        const here = (1000 * post[key]) / post.reach,
          baseline = others ? (1000 * (totals[j] - post[key])) / others : 0;
        return { key, here, baseline, diff: here - baseline };
      })
      .sort((a, b) => b.diff - a.diff);
    const best = comparison[0],
      weak = comparison.at(-1)!;
    const describe = (s: typeof best) =>
      `${s.here.toFixed(1)} ${s.key} per 1,000 reached, compared with ${s.baseline.toFixed(1)} across your other posts.`;
    const worked = !count
      ? "No interactions recorded yet."
      : !others
        ? `${count.toLocaleString("en-US")} interactions so far. This is your first benchmark.`
        : best.diff > 0
          ? strengths[best.key] + " " + describe(best)
          : "No interaction rate exceeded your other posts.";
    const lagged = !others
      ? "A second post will give you a comparison."
      : weak.diff < 0
        ? limits[weak.key] + " " + describe(weak)
        : "No interaction rate fell below the rest of your posts.";
    const next =
      others && weak.diff < 0
        ? experiments[weak.key]
        : !count
          ? experiments.comments
          : "Keep the format and topic. Change only the opening line and compare engagement at a similar reach.";
    return { post, rank, engagement, score, count, worked, lagged, next };
  });
  return { ranked, reach, total, average: 100 * average };
}
