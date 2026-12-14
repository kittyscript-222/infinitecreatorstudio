export const metricLabels = {
  engagement: "Engagement",
  reach: "Reach",
  likes: "Likes",
  comments: "Comments",
  saves: "Saves",
  shares: "Shares",
};
export type Metric = keyof typeof metricLabels;
export type DataPoint = Record<Metric, number> & {
  id: string;
  title: string;
  published: string;
  channel: string;
  rank: number;
  score: number;
};

export function metricValue(post: DataPoint, key: Metric, normalized: boolean) {
  if (!normalized || key === "reach" || key === "engagement") return post[key];
  return (1000 * post[key]) / post.reach;
}

export function describeGap(a: DataPoint, b: DataPoint) {
  const gap = a.engagement - b.engagement;
  if (!gap) return "Both posts had the same engagement rate.";
  const winner = gap > 0 ? "A" : "B";
  const reachLeader =
    a.reach === b.reach ? null : a.reach > b.reach ? "A" : "B";
  const difference =
    Math.abs(gap) < 0.01 ? "less than 0.01" : Math.abs(gap).toFixed(2);
  const prefix =
    reachLeader && reachLeader !== winner
      ? `Post ${reachLeader} reached more people, but post ${winner}`
      : `Post ${winner}`;
  return `${prefix} led on engagement by ${difference} percentage ${difference === "1.00" ? "point" : "points"}.`;
}

export function selectPair(
  posts: DataPoint[],
  first?: string,
  second?: string,
) {
  const a = posts.find((p) => p.id === first) ?? posts[0];
  const b =
    posts.find((p) => p.id !== a.id && p.id === second) ??
    posts.find((p) => p.id !== a.id);
  return { a, b };
}
