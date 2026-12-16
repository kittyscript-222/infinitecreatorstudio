"use client";
import { useState } from "react";
import {
  anchorLaunch,
  launchSequence,
  campaignDates,
  campaignCards,
  formatEvidence,
  type Objective,
} from "@/lib/director";
import type { Post, Card } from "@/lib/week";
import styles from "./director.module.css";

export default function Director({
  posts,
  now,
  occupied,
  topic,
  source,
  start,
  target,
  sell,
  disabled,
  apply,
}: {
  posts: Post[];
  now: Date;
  occupied: string[];
  topic: string;
  source: string;
  start: string;
  target: Card["platform"];
  sell: boolean;
  disabled: boolean;
  apply: (cards: Card[]) => void;
}) {
  const [pace, setPace] = useState(3),
    [metric, setMetric] = useState<Objective>("Engagement"),
    [skip, setSkip] = useState(true),
    [mix, setMix] = useState("suggest");
  const evidence = formatEvidence(posts, target, metric, now);
  const valid = /^20\d\d-\d\d-\d\d$/.test(start) && start <= "2099-12-02";
  const [launch, pin] = useState("");
  const managed = sell && launch;
  const available = valid
    ? campaignDates(start, pace, skip ? occupied : [])
    : [];
  const dates =
    managed && valid && /^20\d\d-\d\d-\d\d$/.test(launch)
      ? anchorLaunch(available, start, launch, skip ? occupied : [])
      : managed
        ? []
        : available;
  const preferred = mix === "suggest" ? evidence.preferred : undefined;
  const plan =
    dates.length && topic.trim().length >= 2
      ? campaignCards(dates, topic, source, target, sell && !managed, preferred)
      : [];
  const cards = managed && plan.length ? launchSequence(plan, launch) : plan;
  const reels = cards.filter((c) => c.kind === "reel").length;
  return (
    <section className={styles.director} id="director">
      <div className="row">
        <div className="eyebrow blue">Creative director</div>
        <span className="chip">30 days</span>
      </div>
      <h2>Plan the next month</h2>
      <p className="hint">
        Use the topic, source material, customer and start date above. Each
        brief takes a different angle.
      </p>
      <div className="pair">
        <label>
          Posts per week
          <select value={pace} onChange={(e) => setPace(+e.target.value)}>
            {[2, 3, 5, 7].map((n) => (
              <option key={n} value={n}>
                {n === 7 ? "Every day" : n}
              </option>
            ))}
          </select>
        </label>
        <label>
          Optimize for
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as Objective)}
          >
            {["Engagement", "Saves", "Shares"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      {target !== "YouTube" ? (
        <>
          <div className={styles.stats}>
            {(
              [
                ["Reels", evidence.reels],
                ["Carousels", evidence.carousels],
              ] as const
            ).map(([label, e]) => (
              <div key={label}>
                <span>
                  {label} · {e.count} posts
                </span>
                <strong>{e.count ? e.median.toFixed(2) + "%" : "—"}</strong>
              </div>
            ))}
          </div>
          <p className="hint">
            Median {metric.toLowerCase()} per reach · {target} · last 90 days.{" "}
            {evidence.preferred
              ? "Try two " +
                evidence.preferred +
                "s for each alternate format. Compare results after the campaign."
              : "Start with a balanced test. A recommendation needs three measured posts per format and a clear difference."}
          </p>
          {evidence.preferred && (
            <label>
              Format mix
              <select value={mix} onChange={(e) => setMix(e.target.value)}>
                <option value="suggest">Favor {evidence.preferred}s</option>
                <option value="even">Alternate evenly</option>
              </select>
            </label>
          )}
        </>
      ) : (
        <p className="hint">
          YouTube uses short video briefs throughout the campaign.
        </p>
      )}
      <label className={styles.skip}>
        <input
          type="checkbox"
          checked={skip}
          onChange={(e) => setSkip(e.target.checked)}
        />
        Skip dates with scheduled posts (UTC)
      </label>
      {sell ? (
        <label>
          Launch date (optional)
          <input
            type="date"
            value={launch}
            min={start}
            onChange={(e) => pin(e.target.value)}
          />
          <small>
            Pick a day within the 30-day plan. One slot that week moves to
            launch day. Earlier posts build awareness and later posts address
            questions.
          </small>
        </label>
      ) : (
        <p className="hint">
          Choose an offer above to plan around a launch date.
        </p>
      )}
      {managed && !dates.length && (
        <p role="alert">
          Choose an open launch date in the next 30 days from the start date.
        </p>
      )}
      {cards.length > 0 ? (
        <>
          <div className="row">
            <strong>{cards.length} briefs</strong>
            <span className="hint">
              {reels} reels · {cards.length - reels} carousels
            </span>
          </div>
          <div className={styles.strip} aria-hidden>
            {cards.map((c) => (
              <span key={c.date} data-kind={c.kind} />
            ))}
          </div>
          {sell && (
            <p className="hint">
              {cards.filter((c) => c.intent === "Sell").length} sales briefs use
              your selected offer. Change each goal before drafting.
            </p>
          )}
          <details>
            <summary>Preview target dates and goals</summary>
            {cards.map((c) => (
              <div key={c.date} className="row hint">
                <span>{c.date}</span>
                <span>
                  {managed && c.brief.split("\n")[1].split(" · ")[0] + " · "}
                  {c.kind} · {c.intent}
                  <small className="block">{c.brief.split("\n")[1]}</small>
                  {c.brief.split("\n")[2] && (
                    <small className="block">
                      Source · {c.brief.split("\n")[2]}
                    </small>
                  )}
                </span>
              </div>
            ))}
          </details>
        </>
      ) : (
        <p className="hint">
          {!valid
            ? "Choose a start date through December 2, 2099."
            : !dates.length
              ? "No open dates. Change the start date or include scheduled days."
              : "Enter a topic above to preview your plan."}
        </p>
      )}
      <button disabled={disabled || !cards.length} onClick={() => apply(cards)}>
        Plan my next 30 days · Free
      </button>
    </section>
  );
}
