import { TrendingUp } from "lucide-react";
import {
  checkpoint,
  milestones,
  change,
  engagement,
  fields,
  reactions,
  type Snapshot,
} from "@/lib/measurements";
import css from "./measurements.module.css";

export default function History({
  published,
  current,
  previous,
}: {
  published: Date;
  current: Snapshot;
  previous: Snapshot[];
}) {
  const now = new Date();
  const rows = [current, ...previous],
    last = previous[0] ?? current;
  const delta = engagement(current) - engagement(last);
  const rates = rows.map(engagement).reverse();
  const peak = Math.max(...rates, 0.01);
  const points = rates.map((r, i) => [
    4 + (232 * i) / Math.max(1, rates.length - 1),
    54 - (r / peak) * 50,
  ]);
  return (
    <details className={css.history}>
      <summary>
        <TrendingUp size={16} className="inline" /> Metric history ·{" "}
        {rows.length} {previous.length ? "readings" : "reading"}
      </summary>
      <div className="fields">
        <strong>Post milestones</strong>
        <small>
          First available reading in the 24 hours after each milestone. Gaps are
          left empty.
        </small>
        {milestones.map((hours) => {
          const value = checkpoint(rows, published, hours, now);
          return (
            <div className="actions-inline" key={hours}>
              <strong>
                {hours < 100 ? hours + " hours" : hours / 24 + " days"}
              </strong>
              {value ? (
                <span>
                  {value.reach.toLocaleString("en-US")} reached ·{" "}
                  {engagement(value).toFixed(2)}% engagement · {value.saves}{" "}
                  saves · {value.shares} shares
                </span>
              ) : (
                <small>
                  {+published + (hours + 24) * 3600000 > +now
                    ? "Pending"
                    : "No reading"}
                </small>
              )}
            </div>
          );
        })}
      </div>
      {previous.length > 0 && (
        <div className={css.motion}>
          <div>
            <div className="eyebrow">Since previous reading</div>
            <strong>
              {change(reactions(current) - reactions(last))} interactions
            </strong>
            <p>
              {change(current.reach - last.reach)} reach ·{" "}
              {change(Math.round(delta * 100) / 100)} percentage points of
              engagement
            </p>
          </div>
          <div>
            <svg viewBox="0 0 240 60" aria-hidden="true">
              <polyline
                fill="none"
                stroke="currentColor"
                strokeLinejoin="round"
                strokeWidth="2.4"
                points={points.map((p) => p.join(",")).join(" ")}
              />
              {points.map(([x, y], i) => (
                <circle
                  cx={x}
                  cy={y}
                  r={i === points.length - 1 ? 3.5 : 2}
                  key={i}
                  fill="currentColor"
                />
              ))}
            </svg>
            <small>Engagement · oldest to newest</small>
          </div>
        </div>
      )}
      <div
        className={css.log}
        role="region"
        tabIndex={0}
        aria-label="Metric history"
      >
        <table>
          <thead>
            <tr>
              <th>Reading (UTC)</th>
              <th>Engagement</th>
              {fields.map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((s, i) => (
              <tr key={i}>
                <td>{s.at.slice(0, 19).replace("T", " ")}</td>
                <td data-label="Engagement">{engagement(s).toFixed(2)}%</td>
                {fields.map((k) => (
                  <td key={k} data-label={k}>
                    {s[k].toLocaleString("en-US")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>
        Shows the latest measurement and up to 30 earlier readings with
        different counts. Corrections can change these totals.
      </small>
    </details>
  );
}
