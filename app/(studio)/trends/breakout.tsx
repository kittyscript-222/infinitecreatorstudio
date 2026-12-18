import { breakouts, unpack, safePostLink } from "@/lib/trend-signals";
import type { planning } from "@/lib/db/planning";
import type { Watch } from "@/lib/intelligence";
import { CreateButton } from "@/app/launch";
import Link from "next/link";
export default function Breakout({
  posts,
  watch,
}: {
  posts: Awaited<ReturnType<ReturnType<typeof planning>["stats"]>>;
  watch: Watch;
}) {
  const own = breakouts(posts)
    .slice(0, 6)
    .map(({ post, lift, median, count, signal }) => ({
      title: post.title,
      platform: post.platform,
      link: safePostLink(post.permalink),
      lift,
      by: "Your " + post.format,
      source:
        post.reach.toLocaleString("en-US") +
        " reached · median " +
        median +
        " across " +
        count +
        " earlier posts",
      signal: signal
        ? signal.lift.toFixed(1) +
          " extra " +
          signal.k +
          " per 1,000 reached vs earlier posts."
        : "Reach increased. Saves, shares and comments per person did not.",
    }));
  const others = watch
    .filter((w) => w.views >= 2 * w.baseline && safePostLink(w.url))
    .map((w) => ({
      title: w.title,
      platform: w.network,
      link: safePostLink(w.url),
      lift: w.views / w.baseline,
      by: w.creator,
      source: w.views + " views · " + w.baseline + " typical · reported",
      signal: "Check the original before using this pattern.",
    }));
  const rows = [...own, ...others].sort((a, b) => b.lift - a.lift);
  return (
    <details className="panel mb-4">
      <summary>Breakout posts · {rows.length} at 2× or higher</summary>
      <p className="hint">
        Your posts from the last 30 days are compared with the median reach of
        5–12 earlier posts in the same format and account. Counts can change
        with age. Watchlist comparisons use the views you entered. Opening cues
        are based on titles.
      </p>
      {!rows.length && (
        <p>
          No breakouts with enough evidence yet.{" "}
          <Link className="blue" href="/performance">
            Review post history →
          </Link>
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((r, i) => {
          const note = unpack(r.title);
          return (
            <article key={i} className="inset fields min-w-0">
              <div className="eyebrow blue">
                {r.lift.toFixed(1)}× · {r.by} · {r.platform}
              </div>
              <h3>{r.title}</h3>
              <small>{r.source}</small>
              <p>{r.signal}</p>
              <p>
                <strong>{note.cue}</strong> · {note.angle}
              </p>
              <div className="actions-inline">
                <CreateButton
                  seed={{
                    title:
                      "Explore this topic in my own words. " +
                      r.title.slice(0, 220) +
                      "\n" +
                      note.angle,
                    format: "Reel",
                    platform: r.platform,
                  }}
                >
                  Develop a new angle
                </CreateButton>
                {r.link && (
                  <a
                    className="blue"
                    href={r.link}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Original ↗
                  </a>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </details>
  );
}
