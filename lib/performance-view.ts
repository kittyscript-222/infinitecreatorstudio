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
