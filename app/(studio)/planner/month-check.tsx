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
  story?: boolean;
  palette?: string[] | null;
};
export default function MonthCheck({
  groups,
  reschedule,
  length,
  month,
  today,
  select,
}: {
  month: string;
  reschedule: (id: string) => void;
  today: string;
  select: (d: string) => void;
  groups: [string, Post[]][];
  length: number;
}) {
  const [goal, set] = useState(3);
  const { weeks, mix, repeats, review } = calendarReview(groups, length, goal);
  const dates = openDates(groups, month, today, length, goal);
  const grid = groups
    .flatMap(([day, posts]) => posts.map((p) => ({ ...p, day })))
    .filter((p) => p.platform === "Instagram" && !p.story)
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
          <strong>Instagram grid · planned covers</strong>
          <small>
            Latest first across selected accounts. Preview titles and palettes,
            excluding Stories. Choose a cover to change its date and time, then
            save in the planner.
          </small>
          <div className="grid grid-cols-3 gap-2">
            {grid.map((p, i) => {
              const colors =
                Array.isArray(p.palette) &&
                p.palette.length === 3 &&
                p.palette.every((c) => /^#[0-9a-f]{6}$/i.test(c))
                  ? p.palette
                  : ["#eef3ff", "#172340", "#315bdf"];
              return (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => reschedule(p.id)}
                  aria-label={"Reschedule " + p.title + " on " + p.day}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "start",
                    justifyContent: "space-between",
                    whiteSpace: "normal",
                    width: "100%",
                    minWidth: 0,
                    aspectRatio: "4/5",
                    overflow: "hidden",
                    padding: "9%",
                    textAlign: "left",
                    background: colors[0],
                    color: colors[1],
                    border: "1px solid var(--line)",
                    borderTop: "4px solid " + colors[2],
                  }}
                >
                  <span style={{ fontSize: 11 }}>
                    {i + 1} · {p.day.slice(5)}
                  </span>
                  <span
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
                  </span>
                  <span style={{ fontSize: 11 }}>{p.kind}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
