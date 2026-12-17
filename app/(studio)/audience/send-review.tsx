"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { reviewSchedule } from "@/lib/commerce/send-window";

export default function SendReview({
  days,
  booked,
  count,
  split = false,
  enabled,
}: {
  days: number[];
  booked: number[];
  count: number;
  split?: boolean;
  enabled: boolean;
}) {
  const [date, setDate] = useState(""),
    [zone, setZone] = useState("UTC");
  const { pending } = useFormStatus();
  const { error, slots } = date
    ? reviewSchedule(date, zone, days, booked, Date.now())
    : { error: "", slots: [] };
  const issue =
    count > 5000
      ? "Narrow this audience to 5,000 or fewer subscribers."
      : count < (split ? 2 : 1)
        ? split
          ? "A subject test needs at least two eligible subscribers."
          : "No subscribers currently match these rules."
        : "";
  const valid = !!slots.length && !slots.some((s) => s.problem) && !issue;
  return (
    <details className="inset">
      <summary>Review send times</summary>
      <div className="fields mt-4">
        <label>
          First send
          <input
            name="date"
            type="datetime-local"
            value={date}
            required
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Time zone
          <input
            name="zone"
            value={zone}
            maxLength={80}
            required
            onChange={(e) => setZone(e.target.value)}
            placeholder="America/New_York"
          />
        </label>
        <button
          className="secondary"
          type="button"
          onClick={() =>
            setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC")
          }
        >
          Use my time zone
        </button>
        {days.length > 1 && (
          <p className="hint">
            Days are 24 hours apart. Local send times may shift with daylight
            saving. New subscribers won’t enter this flow.
          </p>
        )}
        <div role="status" className="fields">
          {error && <p>{error}</p>}
          {slots.map((s, i) => (
            <div key={s.day}>
              <strong>Email {i + 1}</strong> · {s.at} {zone}
              {s.problem && <p>{s.problem}</p>}
            </div>
          ))}
          {issue && <p>{issue}</p>}
          {!enabled && (
            <p className="hint">
              Preview only. Finish delivery setup to schedule.
            </p>
          )}
        </div>
        {enabled && (
          <>
            <label
              className="check"
              key={JSON.stringify([date, zone, count, days])}
            >
              <input
                name="approve"
                type="checkbox"
                required
                disabled={!valid}
              />
              I reviewed the content and approve {days.length}{" "}
              {days.length === 1 ? "email" : "emails"} for up to {count}{" "}
              subscribers.
            </label>
            <button disabled={!valid || pending}>
              {pending
                ? "Scheduling…"
                : days.length === 1
                  ? "Schedule campaign"
                  : "Schedule flow"}
            </button>
          </>
        )}
      </div>
    </details>
  );
}
