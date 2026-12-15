import { formatEvidence } from "./director";
import { rankPosts } from "./performance";
import type { Post } from "./week";

// Recompute from measurements on each visit. A small audience can otherwise
// put a one-like post with one impression permanently at the top.
export function strategy<T extends Post>(posts: T[], now: Date) {
  const measured = posts.filter((p) => p.reach > 0 && +p.published <= +now);
  const mature = measured.filter(
    (p) =>
      p.reach >= 100 &&
      +p.published <= +now - 86400000 &&
      +p.published >= +now - 90 * 86400000,
  );
  const pool = mature.length ? mature : measured;
  const baseline =
    pool.reduce((n, p) => n + p.likes + p.comments + p.shares + p.saves, 0) /
    Math.max(
      1,
      pool.reduce((n, p) => n + p.reach, 0),
    );
  const adjusted = (p: T) =>
    (p.likes + p.shares + p.comments + p.saves + 100 * baseline) /
    (p.reach + 100);
  const winner = pool.sort(
    (a, b) =>
      adjusted(b) - adjusted(a) ||
      +b.published - +a.published ||
      a.id.localeCompare(b.id),
  )[0];
  if (!winner) return;
  const peers = pool.filter((p) => p.platform === winner.platform);
  const evidence = formatEvidence(peers, winner.platform, "Engagement", now);
  const analysis = rankPosts(peers).ranked.find(
    (r) => r.post.id === winner.id,
  )!;
  const format = evidence.preferred
    ? evidence.preferred === "reel"
      ? "Reel"
      : "Carousel"
    : winner.format === "Carousel"
      ? "Carousel"
      : "Reel";
  const why = evidence.preferred
    ? "Median engagement on " +
      winner.platform +
      " was " +
      evidence.reels.median.toFixed(1) +
      "% across " +
      evidence.reels.count +
      " reels and " +
      evidence.carousels.median.toFixed(1) +
      "% across " +
      evidence.carousels.count +
      " carousels."
    : "Start with a " +
      format.toLowerCase() +
      ". There isn’t enough evidence to favor one format yet.";
  return { winner, format, why, analysis, qualified: mature.length } as const;
}

export function firstHook(topic: string) {
  const subject = topic
    .trim()
    .replace(/[.!?]+$/, "")
    .trim();
  return subject.length >= 2
    ? "Where should you start with " + subject + "? Try this one small change."
    : "";
}

// Send only a fixed editorial instruction. Metrics, identifiers and the text of
// previously published posts stay out of the provider request.
export function learningFocus(
  posts: Post[],
  platform: string,
  kind: string,
  now: Date,
) {
  const cohort = posts.filter(
    (p) =>
      p.platform === platform &&
      p.format.toLowerCase() === kind &&
      p.reach >= 100 &&
      +p.published <= +now - 86400000 &&
      +p.published >= +now - 90 * 86400000,
  );
  if (cohort.length < 4) return;
  const recent = cohort.sort((a, b) => +b.published - +a.published)[0];
  return rankPosts(cohort).ranked.find((row) => row.post.id === recent.id)
    ?.focus;
}
