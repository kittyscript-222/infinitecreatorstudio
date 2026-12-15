import type { Draft } from "./ai/model";

export type WorkItem = {
  id: string;
  title: string;
  kind: Draft["kind"];
  review: "draft" | "changes" | "approved" | "review";
  story: boolean;
};

export function editingPath(item: Pick<WorkItem, "id" | "kind" | "review">) {
  if (item.review !== "draft" && item.review !== "changes") return;
  if (item.kind === "carousel") return "/carousels/" + item.id;
  if (item.kind === "reel") return "/reels/" + item.id;
}
export function workPath(item: Pick<WorkItem, "id" | "kind" | "review">) {
  return editingPath(item) ?? "/content/" + item.id;
}
export function formatName(item: Pick<WorkItem, "story" | "kind">) {
  if (item.story) return "Story";
  return { reel: "Reel", carousel: "Carousel", idea: "Idea", trend: "Trend" }[
    item.kind
  ];
}
export const reviewLabels = {
  draft: "Draft",
  review: "In review",
  changes: "Changes requested",
  approved: "Approved",
};
