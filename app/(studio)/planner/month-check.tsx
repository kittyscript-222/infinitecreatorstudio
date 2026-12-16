"use client";
import { useState } from "react";
import Link from "next/link";
import { calendarReview, openDates } from "@/lib/calendar-review";
type Post = {
  title: string;
  id: string;
  platform: string;
  intent: string;
  review: string;
  kind: string;
};
export default function MonthCheck({
  groups,
  length,
  month,
  today,
  select,
}: {
  month: string;
  today: string;
  select: (d: string) => void;
  groups: [string, Post[]][];
  length: number;
}) {
  const [goal, set] = useState(3);
  const { weeks, mix, repeats, review } = calendarReview(groups, length, goal);
  const dates = openDates(groups, month, today, length, goal);
  const grid = groups
    .flatMap(([, posts]) => posts)
    .filter((p) => p.platform === "Instagram")
    .reverse()
    .slice(0, 12);
  return (
    <div className="fields">
      <label>
        Weekly target
        <select value={goal} onChange={(e) => set(Number(e.target.value))}>
          {[1, 2, 3, 4, 5, 6, 7, 10, 14].map((n) => (
            <option key={n} value={n}>
              {n} posts
            </option>
          ))}
        </select>
      </label>
      <small>
        Seven-day periods from the first of the month. The last target adjusts
        for a shorter period.
      </small>
      {weeks.map((w) => (
        <div key={w.first} className="row">
          <span>
            Days {w.first}–{w.last}
          </span>
          <progress
            max={w.target}
            value={Math.min(w.target, w.count)}
            aria-label={"Period starting on day " + w.first}
          />
          <strong>
            {w.count} / {w.target}
          </strong>
        </div>
      ))}
      {dates.length > 0 && (
        <details>
          <summary>{dates.length} suggested open dates</summary>
          <p>
            Choose an empty day to fill the date field. Review your post and
            time before saving.
          </p>
          <div className="actions-inline">
            {dates.map((d) => (
              <button
                key={d}
                type="button"
                className="secondary small"
                onClick={() => select(d)}
              >
                {d}
              </button>
            ))}
          </div>
        </details>
      )}
      <div className="actions-inline">
        {["Grow", "Brand", "Sell"].map((label) => (
          <span className="chip" key={label}>
            {label} · {mix.get(label) ?? 0}
          </span>
        ))}
      </div>
      <p>
        {review} awaiting approval · {repeats.length} repeated openings on the
        same platform
      </p>
      {repeats.slice(0, 5).map((p) => (
        <Link className="blue" key={p.id} href={"/content/" + p.id}>
          Review opening · {p.title}
        </Link>
      ))}
      <Link href="/week" className="blue">
        Fill gaps with a weekly plan →
      </Link>
      {grid.length > 0 && (
        <>
          <strong>Instagram grid · draft titles</strong>
          <small>
            Latest planned posts first, across the selected accounts. This shows
            posting order only.
          </small>
          <div className="grid grid-cols-3 gap-2">
            {grid.map((p, i) => (
              <Link
                key={p.id}
                className="panel"
                style={{
                  aspectRatio: "4/5",
                  overflow: "hidden",
                  padding: "8%",
                  background:
                    p.intent === "Grow"
                      ? "#ebf1ff"
                      : p.intent === "Sell"
                        ? "#e4f5ef"
                        : "#f6f8fc",
                }}
                href={"/content/" + p.id}
              >
                <small>
                  {i + 1} · {p.kind}
                </small>
                <p
                  style={{
                    overflowWrap: "anywhere",
                    display: "-webkit-box",
                    WebkitLineClamp: 4,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                    fontSize: "clamp(12px,1.4vw,20px)",
                  }}
                >
                  {p.title}
                </p>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
