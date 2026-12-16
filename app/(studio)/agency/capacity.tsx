"use client";
import { useState } from "react";
import { forecast, type Load } from "@/lib/agency";
export default function Capacity({
  clients,
}: {
  clients: (Load & { gap: number; handle: string })[];
}) {
  const [budget, set] = useState({
    hours: 20,
    create: 60,
    revise: 25,
    review: 10,
  });
  const work = clients
    .map((c) => ({ ...forecast(c, budget), handle: c.handle }))
    .sort((a, b) => b.minutes - a.minutes);
  const total = work.reduce((a, c) => a + c.minutes, 0);
  const delta = budget.hours * 60 - total;
  return (
    <details className="inset">
      <summary>
        Weekly production estimate · {(total / 60).toFixed(1)} hours
      </summary>
      <div className="fields">
        <p>
          Assumes you can use undated approved posts first, then review
          requests, revisions and unfinished drafts. Each unfinished piece gets
          a final review. Excludes scheduling and client waiting time.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {(["hours", "create", "revise", "review"] as const).map((key) => (
            <label key={key}>
              {
                {
                  hours: "Available team hours",
                  create: "New post · min",
                  revise: "Finish or revise · min",
                  review: "Final review · min",
                }[key]
              }
              <input
                type="number"
                min={0}
                max={1000}
                value={budget[key]}
                onChange={(e) =>
                  set({
                    ...budget,
                    [key]: Math.min(
                      1000,
                      Math.max(0, Math.round(Number(e.target.value))),
                    ),
                  })
                }
              />
            </label>
          ))}
        </div>
        <strong role="status">
          {(Math.abs(delta) / 60).toFixed(1)} hours{" "}
          {delta < 0 ? "over capacity" : "remaining"}
        </strong>
        {work.map((c) => (
          <div className="row" key={c.handle}>
            <strong>@{c.handle}</strong>
            <span>
              {c.fresh} new · {c.revisions + c.drafts} to finish · {c.approvals}{" "}
              awaiting review · {c.minutes} min
            </span>
          </div>
        ))}
      </div>
    </details>
  );
}
