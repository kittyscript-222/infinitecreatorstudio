"use client";
import { engagementChange } from "@/lib/client-insights";
import Link from "next/link";
import { useState } from "react";
import styles from "./report.module.css";
type Row = {
  title: string;
  platform: string;
  day: string;
  reach: number;
  interactions: number;
  leads?: number;
  bookings?: number;
};
export default function Report({
  handle,
  date,
  summary,
  previous,
  experiment,
  rows,
}: {
  handle: string;
  date: string;
  summary: { reach: number; total: number; average: number };
  previous: { average: number; count: number };
  rows: Row[];
  experiment?: string;
}) {
  const [name, brand] = useState("");
  const [accent, color] = useState("#3459dd");
  const [include, includeOutcomes] = useState(false);
  const [notes, write] = useState("");
  return (
    <main className={styles.report}>
      <div className="panel fields">
        <Link className="blue" href="/agency">
          ← Agency desk
        </Link>
        <label>
          Agency name
          <input
            maxLength={90}
            value={name}
            onChange={(e) => brand(e.target.value)}
          />
        </label>
        <label>
          Accent color
          <input
            type="color"
            value={accent}
            onChange={(e) => color(e.target.value)}
          />
        </label>
        <label>
          Recommendations
          <textarea
            rows={3}
            maxLength={1600}
            value={notes}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="secondary"
          disabled={!rows.length || !summary.total}
          onClick={() => {
            if (
              notes.trim() &&
              !window.confirm("Replace the current recommendations?")
            )
              return;
            const first = rows[0];
            write(
              "“" +
                first.title.slice(0, 180) +
                "” on " +
                first.platform +
                " led with " +
                first.interactions +
                " interactions on a reach of " +
                first.reach +
                " (" +
                ((100 * first.interactions) / first.reach).toFixed(1) +
                "% engagement). " +
                (experiment ??
                  "Test a different opening on the same topic and format. Compare engagement after the same number of days."),
            );
          }}
        >
          Draft recommendations
        </button>
        {rows.some((row) => row.leads !== undefined) && (
          <label>
            <input
              type="checkbox"
              checked={include}
              onChange={(e) => includeOutcomes(e.target.checked)}
            />{" "}
            Include recorded leads and bookings in the client copy
          </label>
        )}
        <button disabled={!rows.length} onClick={() => window.print()}>
          Print or save PDF
        </button>
        <small>
          These edits apply to this report only. Disable browser headers and
          footers in the print dialog to hide the site address.
        </small>
      </div>
      <article style={{ borderTop: "6px solid " + accent }}>
        <strong>{name}</strong>
        <h1>@{handle}</h1>
        <p>
          30 days ending {date} UTC · {rows.length} posts with reach from the
          latest 200 results
        </p>
        {!rows.length ? (
          <p>
            No measured posts in this period. Import results in Performance
            first.
          </p>
        ) : (
          <>
            <h2>{summary.average.toFixed(1)}% engagement</h2>
            <p>
              {summary.total.toLocaleString("en-US")} interactions across{" "}
              {summary.reach.toLocaleString("en-US")} summed post reach. Viewers
              may appear more than once.
            </p>
            <p>
              {engagementChange({ ...summary, count: rows.length }, previous)}
            </p>
            <p className="hint">
              Compares post groups using metrics available today. Older posts
              have had longer to collect interactions. The 200-result limit can
              truncate either group.
            </p>
            {notes && (
              <>
                <h2>Recommendations</h2>
                <p className="whitespace-pre-wrap">{notes}</p>
              </>
            )}
            <h2>Posts by interactions</h2>
            <p>Likes, comments, saves and shares</p>
            {rows.map((r, i) => (
              <section key={i}>
                <strong>
                  {i + 1}. {r.title}
                </strong>
                <p>
                  {r.day} · {r.platform} · {r.reach} reach · {r.interactions}{" "}
                  interactions · {((100 * r.interactions) / r.reach).toFixed(1)}
                  %
                </p>
                {include && r.leads !== undefined && (
                  <p>
                    Recorded · {r.leads} leads · {r.bookings} bookings
                  </p>
                )}
              </section>
            ))}
          </>
        )}
      </article>
    </main>
  );
}
