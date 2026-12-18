import { reactions } from "./measurements";
import type { Post } from "./week";
export function leaders<T extends Post>(posts: T[], now = Date.now()) {
  return posts
    .filter(
      (p) =>
        p.published.getTime() <= now &&
        p.published.getTime() >= now - 30 * 86400000 &&
        p.reach > 0,
    )
    .map((p) => ({ ...p, interactions: reactions(p) }))
    .sort((a, b) => b.interactions - a.interactions || b.reach - a.reach);
}
export function safePostLink(url: string | null) {
  if (!url) return;
  try {
    const u = new URL(url);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      /^(?:[a-z0-9-]+\.)*(instagram\.com|tiktok\.com)$/.test(u.hostname)
    )
      return u.href;
  } catch {
    return;
  }
}

// Compare a post with earlier posts on the same platform, format and account.
// A small audience can break out even when raw engagement stays below larger pages.
export function breakouts<
  T extends Post & { sourceConnection?: string | null },
>(posts: T[], now = Date.now()) {
  const day = 86400000;
  const distinct = [...new Map(posts.map((p) => [p.id, p])).values()].filter(
    (p) =>
      p.reach > 0 &&
      +p.published <= now - day &&
      +p.published >= now - 90 * day,
  );
  return distinct
    .flatMap((post) => {
      if (+post.published < now - 30 * day) return [];
      const peers = distinct
        .filter(
          (p) =>
            p.platform === post.platform &&
            p.format === post.format &&
            p.sourceConnection === post.sourceConnection &&
            +p.published < +post.published,
        )
        .sort((a, b) => +b.published - +a.published)
        .slice(0, 12);
      if (peers.length < 5) return [];
      const sorted = peers.map((p) => p.reach).sort((a, b) => a - b);
      const median =
        (sorted[Math.floor(sorted.length / 2)] +
          sorted[Math.floor((sorted.length - 1) / 2)]) /
        2;
      if (post.reach < Math.max(100, 2 * median)) return [];
      const strongest = (["saves", "shares", "comments"] as const)
        .map((k) => ({
          k,
          lift:
            1000 *
            (post[k] / post.reach -
              peers.reduce((n, p) => n + p[k], 0) /
                peers.reduce((n, p) => n + p.reach, 0)),
        }))
        .sort((a, b) => b.lift - a.lift)[0];
      return [
        {
          post,
          median,
          count: peers.length,
          lift: post.reach / median,
          signal: strongest.lift > 0 ? strongest : null,
        },
      ];
    })
    .sort((a, b) => b.lift - a.lift);
}
export function unpack(title: string) {
  const cue = /[?？]/.test(title)
    ? [
        "Question",
        "Answer on the first frame, then demonstrate a common exception.",
      ]
    : /\b(why|stop|mistake|never|wrong)\b/i.test(title)
      ? [
          "Challenge",
          "Show a familiar mistake and test an alternative in the same shot.",
        ]
      : /\d/.test(title)
        ? [
            "Specific number",
            "Show one step in full. Use a different example and your own measurements.",
          ]
        : /\b(my|I|we)\b/i.test(title)
          ? [
              "Personal scene",
              "Film the decision that changed your approach. Use a scene you experienced.",
            ]
          : [
              "Topic",
              "Show the result first, then work backwards to the decision that made it possible.",
            ];
  return { cue: cue[0], angle: cue[1] };
}
