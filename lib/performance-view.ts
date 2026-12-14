import type { Counts } from "./measurements";

export const postOrders = {
  rank: "Highest engagement rate",
  recent: "Newest first",
  reach: "Most reach",
  saves: "Most saves",
  shares: "Most shares",
  comments: "Most comments",
  likes: "Most likes",
  savesRate: "Saves per 1,000 reached",
  sharesRate: "Shares per 1,000 reached",
  commentsRate: "Comments per 1,000 reached",
} as const;
export type PostOrder = keyof typeof postOrders;
export function postOrder(requested?: string): PostOrder {
  return requested && Object.hasOwn(postOrders, requested)
    ? (requested as PostOrder)
    : "rank";
}
type Post = Counts & { published: Date; format: string };
export function orderValue(p: Post, order: PostOrder) {
  switch (order) {
    case "rank":
      return 0; // Keep the original engagement ranking, including ties.
    case "recent":
      return +p.published;
    case "savesRate":
      return (p.saves * 1000) / p.reach;
    case "sharesRate":
      return (p.shares * 1000) / p.reach;
    case "commentsRate":
      return (p.comments * 1000) / p.reach;
    default:
      return p[order];
  }
}
export function postWindow<T extends { post: Post }>(
  ranked: T[],
  days: number,
  format: string,
  now: number,
  oldestAtLimit?: number,
) {
  const length = days * 86400000,
    start = now - length,
    prior = start - length;
  const matches = format
    ? ranked.filter((r) => r.post.format === format)
    : ranked;
  const filtered = days
    ? matches.filter((r) => +r.post.published >= start)
    : [...matches];
  // Don't compare against a truncated older window when we hit the query cap.
  const previous =
    days &&
    filtered.length &&
    (oldestAtLimit === undefined || oldestAtLimit < prior)
      ? matches
          .filter(
            (r) => +r.post.published >= prior && +r.post.published < start,
          )
          .map((r) => r.post)
      : [];
  return { filtered, previous };
}
