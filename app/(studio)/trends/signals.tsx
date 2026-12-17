import Link from "next/link";
import type { planning } from "@/lib/db/planning";
import { leaders, safePostLink } from "@/lib/trend-signals";

export default function Signals({
  posts,
}: {
  posts: Awaited<ReturnType<ReturnType<typeof planning>["stats"]>>;
}) {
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
    </div>
  );
}
