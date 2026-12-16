import Link from "next/link";
import type { planning } from "@/lib/db/planning";
import { leaders, safePostLink, trendingVideos } from "@/lib/trend-signals";

export default async function Signals({
  posts,
}: {
  posts: Awaited<ReturnType<ReturnType<typeof planning>["stats"]>>;
}) {
  const videos = await trendingVideos();
  const now = Date.now();
  const pace = videos
    ?.flatMap((v) => {
      const age = (now - Date.parse(v.publishedAt)) / 86400000;
      return age >= 1 && age <= 14
        ? [{ ...v, average: Math.round(v.viewCount / age) }]
        : [];
    })
    .sort((a, b) => b.average - a.average)
    .slice(0, 3);
  const recent = leaders(posts).slice(0, 12);
  return (
    <div className="fields mb-5">
      <details className="panel" open={recent.length > 0}>
        <summary>Your strongest posts · Last 30 days</summary>
        <p className="hint">
          Ranked by total likes, saves, shares and comments from your latest 200
          measured posts. Engagement is interactions divided by reach.
        </p>
        {!recent.length && (
          <Link href="/performance" className="blue">
            Import results or log a post with reach to see your rankings →
          </Link>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          {recent.map((p) => (
            <div className="panel fields min-w-0" key={p.id}>
              <div className="eyebrow">
                {p.platform} · {p.published.toISOString().slice(0, 10)} ·{" "}
                {p.sourceConnection && !p.supplemented
                  ? "Connected"
                  : "Reported"}
              </div>
              <strong className="break-words">{p.title}</strong>
              <div>
                {p.reach.toLocaleString("en-US")} reach · {p.interactions}{" "}
                interactions · {((100 * p.interactions) / p.reach).toFixed(1)}%
                engagement
              </div>
              <div className="actions-inline">
                {safePostLink(p.permalink) && (
                  <a
                    href={safePostLink(p.permalink)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Original ↗
                  </a>
                )}
                <Link className="blue" href={"/carousels?expand=" + p.id}>
                  Carousel
                </Link>
                <Link className="blue" href={"/reels?expand=" + p.id}>
                  Reel script
                </Link>
                <Link className="blue" href={"/week?post=" + p.id}>
                  Plan a week →
                </Link>
              </div>
            </div>
          ))}
        </div>
      </details>
      {videos && (
        <details className="panel">
          <summary>YouTube · Popular in the US</summary>
          <p className="hint">
            YouTube’s most popular chart. Counts can be cached for an hour.
            These are public examples across topics.
          </p>
          {!videos.length && (
            <p>
              Examples are unavailable right now. You can still research below.
            </p>
          )}
          {pace && pace.length > 0 && (
            <div className="panel fields">
              <strong>Fast starts · last two weeks</strong>
              <small>
                Highest average views per day since publication among chart
                entries aged 1–14 days. Averages can hide recent slowdowns.
              </small>
              {pace.map((v) => (
                <Link key={v.id} className="blue" href={"/reels?video=" + v.id}>
                  {v.average.toLocaleString("en-US")} views/day · {v.title} →
                </Link>
              ))}
            </div>
          )}
          {videos.map((v) => (
            <div key={v.id} className="py-3">
              <a
                className="blue"
                href={"https://www.youtube.com/watch?v=" + v.id}
                target="_blank"
                rel="noreferrer"
              >
                {v.title} ↗
              </a>
              <p className="hint">
                {v.channelTitle} · {v.publishedAt.slice(0, 10)} ·{" "}
                {v.viewCount.toLocaleString("en-US")} views{" "}
                {v.likeCount !== undefined && " · " + v.likeCount + " likes"}{" "}
                {v.commentCount !== undefined &&
                  " · " + v.commentCount + " comments"}
              </p>
              <Link className="blue" href={"/reels?video=" + v.id}>
                Draft a reel on this topic →
              </Link>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
