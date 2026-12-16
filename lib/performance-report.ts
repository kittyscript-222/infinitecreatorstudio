import type { PostOrder } from "./performance-view";
import type { DataPoint } from "./post-comparison";
import { reactions } from "./measurements";

export type ReportPoint = DataPoint & { source: string };
export type ReportSummary = {
  subtitle: string;
  benchmark: number;
  next: string;
  bestId: string;
  sort: PostOrder;
};

export function totals(posts: Parameters<typeof reactions>[0][]) {
  const reach = posts.reduce((sum, p) => sum + p.reach, 0);
  const total = posts.reduce((sum, p) => sum + reactions(p), 0);
  return { reach, total, average: reach ? (100 * total) / reach : 0 };
}

// Untrusted post titles can contain literal spreadsheet formulas, separators,
// embedded line breaks or Unicode formatting characters before an operator.
export function cell(value: string | number) {
  if (typeof value === "number") return String(value);
  const escaped = value.replaceAll('"', '""');
  const flag =
    /^[\s\p{Cc}\p{Cf}]*[+=@\-＋＝＠－]/u.test(value) || /^[\r\n\t]/.test(value);
  return '"' + (flag ? "'" : "") + escaped + '"';
}

export function reportCsv(posts: ReportPoint[]) {
  const rows = [
    [
      "Rank",
      "Score out of 10",
      "Published (UTC)",
      "Channel",
      "Title",
      "Reach",
      "Likes",
      "Comments",
      "Saves",
      "Shares",
      "Interactions",
      "Engagement (%)",
      "Source",
      "Saves per 1000 reached",
      "Shares per 1000 reached",
      "Comments per 1000 reached",
    ],
    ...posts.map((p) => [
      p.rank,
      p.score,
      p.published,
      p.channel,
      p.title,
      p.reach,
      p.likes,
      p.comments,
      p.saves,
      p.shares,
      reactions(p),
      p.engagement.toFixed(2),
      p.source,
      ...[p.saves, p.shares, p.comments].map((n) =>
        ((1000 * n) / p.reach).toFixed(2),
      ),
    ]),
  ];
  return (
    "\ufeff" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"
  );
}
