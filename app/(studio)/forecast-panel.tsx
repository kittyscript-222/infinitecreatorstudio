"use client";
import { milestones } from "@/lib/measurements";
import { useState } from "react";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import type { Draft } from "@/lib/ai/model";
import { goalAdvice, goals, type Goal } from "@/lib/post-forecast";
import { openingIssue } from "@/lib/creative-transfer";
import { reportFailure } from "@/lib/failures";
import { evaluateDraft } from "./forecast";
import css from "./forecast.module.css";
type Result = NonNullable<Awaited<ReturnType<typeof evaluateDraft>>["data"]>;
const number = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export default function ForecastPanel({
  draft,
  workspace,
  piece,
  account,
  apply,
  locked,
}: {
  draft: Draft;
  workspace: string;
  piece: string;
  account?: string;
  apply: (title: string) => void;
  locked: boolean;
}) {
  const [hours, chooseHours] = useState<number>();
  const [goal, choose] = useState<Goal>("Engagement");
  const [candidate, write] = useState("");
  const [saved, save] = useState<{ key: string; data: Result }>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const { lines, caption, avatarId } = draft;
  const request = {
    workspace,
    hours,
    piece,
    account,
    candidate,
    lines,
    caption,
    avatarId,
  };
  const key = JSON.stringify(request);
  const data = saved?.key === key ? saved.data : undefined;
  const prediction = data?.predictions[goal];
  const result = prediction?.report;
  const test = result?.test;
  const problem = candidate.trim() ? openingIssue(candidate) : "";
  async function run(track?: "save" | "remove") {
    wait(true);
    warn("");
    save(undefined);
    try {
      const outcome = await evaluateDraft({ ...request, track });
      if (outcome.data) save({ key, data: outcome.data });
      else warn(outcome.error);
    } catch (e) {
      reportFailure("editor.forecast", e);
      warn("Couldn’t load your results. Your edits are safe. Try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <details className={css.panel}>
      <summary>
        <BarChart3 size={17} aria-hidden /> Before you post · Forecast
      </summary>
      <div className="fields">
        <small>
          Compare this opening with your past {draft.platform} posts. Check the
          whole draft against your audience and offer. Free · No AI credits.
        </small>
        <div className="pair">
          <label>
            Forecast goal
            <select
              value={goal}
              disabled={busy}
              onChange={(e) => choose(e.target.value as Goal)}
            >
              {goals.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label>
            Alternative opening
            <input
              maxLength={240}
              placeholder="Optional · up to 11 words"
              disabled={busy}
              value={candidate}
              onChange={(e) => write(e.target.value)}
            />
          </label>
        </div>
        <label>
          Measurement window
          <select
            disabled={busy}
            value={hours ?? ""}
            onChange={(e) => chooseHours(Number(e.target.value) || undefined)}
          >
            <option value="">Automatic · first eligible reading</option>
            {milestones.map((h) => (
              <option key={h} value={h}>
                {h < 100 ? h + " hours" : h / 24 + " days"} after posting
              </option>
            ))}
          </select>
        </label>
        {hours && (
          <small>
            Uses the first recorded measurement in the 24 hours starting at this
            point. Posts without one are excluded. Lifetime sales totals stay
            separate.
          </small>
        )}
        {problem && <small>{problem}</small>}
        <button
          type="button"
          disabled={busy || !!problem || draft.brandId !== account}
          onClick={() => run()}
        >
          {busy
            ? "Checking history…"
            : data
              ? "Refresh forecast"
              : "Check post potential"}
        </button>
        {draft.brandId !== account && (
          <small>
            Switch to this draft’s account to use its performance history.
          </small>
        )}
        {error && <span role="alert">{error}</span>}
        {saved && !data && (
          <small role="status">
            The draft or comparison changed. Run the forecast again.
          </small>
        )}
        {data && prediction && (
          <>
            <div className="eyebrow">
              {data.owner} · {draft.platform} · {data.format}
            </div>
            {data.range && (
              <details className={css.evidence}>
                <summary>Reach and forecast accuracy</summary>
                <p>
                  Typical reach · {number(data.range.central)}. The middle half
                  reached {number(data.range.low)}–{number(data.range.high)}{" "}
                  people. This range describes comparable posts.
                </p>
                {data.tracking && (
                  <>
                    <p>
                      {data.tracking.count} of {data.tracking.tracked} tracked
                      forecasts matched a unique opening published within 30
                      days on this profile, platform and format in the same
                      measurement window.
                    </p>
                    {data.tracking.original && (
                      <p>
                        Saved {goal.toLowerCase()} forecast ·{" "}
                        {number(data.tracking.original[goal])} per 1,000.{" "}
                        {data.tracking.changed
                          ? "The opening has changed."
                          : ""}
                      </p>
                    )}
                    {data.tracking.count > 0 && result && (
                      <p>
                        Latest matched rate ·{" "}
                        {number(data.tracking.comparisons[goal].last!.estimate)}{" "}
                        estimated,{" "}
                        {number(data.tracking.comparisons[goal].last!.actual)}{" "}
                        recorded. Average absolute error ·{" "}
                        {number(data.tracking.comparisons[goal].mae)} per 1,000.
                        Typical reach missed by{" "}
                        {number(data.tracking.comparisons.reach.mae)} on
                        average.
                      </p>
                    )}
                    <p>
                      Keep up to 75 forecasts per profile. Matching uses a
                      fingerprint of the opening. Save before posting. Use the
                      same opening when logging the result within 30 days.
                      Reused or ambiguous openings are excluded.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      className="secondary small"
                      onClick={() => {
                        if (
                          !data.tracking?.saved ||
                          confirm(
                            "Remove this saved forecast for this measurement window?",
                          )
                        )
                          void run(data.tracking?.saved ? "remove" : "save");
                      }}
                    >
                      {data.tracking.saved
                        ? "Remove saved forecast"
                        : "Track this forecast"}
                    </button>
                  </>
                )}
              </details>
            )}
            {result &&
              data.tracking &&
              !!data.tracking.comparisons[goal].offset && (
                <div className={css.evidence}>
                  <strong>
                    Adjusted estimate ·{" "}
                    {number(
                      Math.max(
                        0,
                        result.candidates[0].value +
                          data.tracking.comparisons[goal].offset,
                      ),
                    )}{" "}
                    per 1,000
                  </strong>
                  <p>
                    Correcting the earlier half’s median error reduced error by
                    at least 10% on the later half of {data.tracking.count}{" "}
                    matched posts. The original estimate stays below for
                    comparison.
                  </p>
                </div>
              )}
            {result && (
              <div
                className={css.goals}
                role="group"
                aria-label="Compare goals per 1,000 reached"
              >
                {goals.map((g) => {
                  const report = data.predictions[g].report;
                  const current = report?.candidates[0];
                  return (
                    <button
                      type="button"
                      key={g}
                      aria-pressed={goal === g}
                      onClick={() => choose(g)}
                    >
                      <span>{g}</span>
                      <strong>{current ? number(current.value) : "—"}</strong>
                      <small>
                        {current?.supported ? "Estimate" : "Median"}
                      </small>
                    </button>
                  );
                })}
              </div>
            )}
            <div role="status">
              {result ? (
                <>
                  <div className={css.metric}>
                    {number(result.candidates[0].value)}{" "}
                    <small>
                      {goal === "Engagement"
                        ? "interactions"
                        : goal.toLowerCase()}{" "}
                      per 1,000 reached
                    </small>
                  </div>
                  <strong>
                    {result.candidates[0].supported
                      ? "Estimated rate for this opening"
                      : "Historical median only"}
                  </strong>
                  <p className="hint">
                    Middle half of {prediction.count} posts ·{" "}
                    {number(result.low)}–{number(result.high)} per 1,000.{" "}
                    {hours
                      ? "Measured within the selected window."
                      : "First eligible measurement " +
                        (prediction.week ? "1–7" : "over 7 to 90") +
                        " days after posting."}
                  </p>
                </>
              ) : (
                <>
                  <strong>
                    Building your baseline · {prediction.count} of 8 comparable
                    posts
                  </strong>
                  <p className="hint">
                    {hours
                      ? "Choose Automatic for a broader comparison."
                      : "Record results at 1–7 days for the same account, platform and format."}{" "}
                    Each needs 100 reach. You can still review the copy below.
                  </p>
                </>
              )}
            </div>
            <div className={css.advice}>
              <strong>Try this for {goal.toLowerCase()}</strong>
              <p className={css.copy}>{goalAdvice(goal, lines, caption)}</p>
            </div>
            <details>
              <summary>Which posts count?</summary>
              {hours ? (
                <p>
                  Only readings in the selected window with at least 100 reach
                  count. Replays exclude data collected after the post being
                  tested.
                </p>
              ) : (
                <>
                  <p className="hint">
                    First qualifying measurement · {prediction.coverage.early}{" "}
                    in days 1–7 · {prediction.coverage.late} after day 7 through
                    day 90. We use one group at a time.
                  </p>
                  <p className="hint">
                    {prediction.coverage.excluded} posts lacked a qualifying
                    measurement. Record results around 48 hours after posting,
                    once reach is at least 100. Historical tests need earlier
                    results recorded before each new post.
                  </p>
                </>
              )}
            </details>
            {result && (
              <>
                {test && (
                  <div className={css.evidence}>
                    <strong>Historical check · {test.count} later posts</strong>
                    <p>
                      Average absolute error per 1,000 · {number(test.mae)}{" "}
                      using openings vs {number(test.baseline)} using the
                      median.
                    </p>
                    {test.drifting && (
                      <p>
                        Opening predictions missed by over 10% more than the
                        median on the latest six checks. Using the median until
                        accuracy recovers.
                      </p>
                    )}
                    {test.pairs > 0 && (
                      <p>
                        Relative order · {Math.round(test.order * 100)}% across{" "}
                        {test.pairs} pairs. Tied estimates get half credit.
                      </p>
                    )}
                    <details>
                      <summary>Replay recent predictions</summary>
                      <p>
                        These are simulations using earlier measurements. Each
                        row shows {goal.toLowerCase()} per 1,000 reached. Where
                        opening evidence was thin, the simulation used the
                        median.
                      </p>
                      <p>
                        Median absolute error · {number(test.typicalMiss)}. The
                        90th percentile error was {number(test.largeMiss)}.
                      </p>
                      {test.recent.map((row, i) => (
                        <div className={css.replay} key={i}>
                          <small>
                            {new Date(row.published).toISOString().slice(0, 10)}{" "}
                            UTC
                          </small>
                          <strong>{row.title}</strong>
                          <p>
                            Model {number(row.value)} · Median{" "}
                            {number(row.base)} · Actual {number(row.y)}
                          </p>
                        </div>
                      ))}
                    </details>
                  </div>
                )}
                {!test?.passed ? (
                  <small>
                    Opening ranking is off. It needs 12 later tests, at least 30
                    comparable pairs, 60% ordering agreement and at least 5%
                    lower error than the median. Both halves of the test period
                    must improve.
                  </small>
                ) : (
                  <>
                    <strong>
                      {result.leader === null
                        ? !result.candidates[0].supported
                          ? "Limited evidence for your current opening"
                          : result.candidates.filter((c) => c.supported)
                                .length < 2
                            ? "Compare with another supported opening"
                            : "Too close to call"
                        : "Leading opening · check it against the body"}
                    </strong>
                    <small>
                      Rates below use title patterns and shared words. An
                      opening needs at least three relevant examples with enough
                      combined weight. Small differences can be noise.
                    </small>
                    {result.candidates
                      .slice()
                      .sort(
                        (a, b) =>
                          Number(b.supported) - Number(a.supported) ||
                          b.value - a.value,
                      )
                      .map((c) => (
                        <div className={css.candidate} key={c.index}>
                          <div className="row">
                            <strong>
                              {!c.index
                                ? "Current"
                                : c.index === result.leader
                                  ? "Leading alternative"
                                  : "Alternative"}
                            </strong>
                            <span>
                              {c.supported
                                ? number(c.value) + " / 1,000"
                                : "Limited evidence"}
                            </span>
                          </div>
                          <p>{c.title}</p>
                          {c.supported && (
                            <small>
                              {number(Math.abs(c.value - result.base))}{" "}
                              {c.value >= result.base ? "above" : "below"} the
                              median per 1,000 · {c.matches} similar posts
                            </small>
                          )}
                          {data.fit
                            .find((f) => f.title === c.title)
                            ?.flags.map((flag) => (
                              <small className={css.caution} key={flag}>
                                {flag}
                              </small>
                            ))}
                          {data.fit
                            .find((f) => f.title === c.title)
                            ?.matches.map((match) => (
                              <small key={match}>{match}</small>
                            ))}
                          {!!c.peers.length && (
                            <details className={css.sources}>
                              <summary>Similar past openings</summary>
                              {c.peers.map((p, i) => (
                                <p key={i}>
                                  {p.title}
                                  <small>
                                    {number(p.rate)} / 1,000 · {number(p.reach)}{" "}
                                    reached ·{" "}
                                    {p.common.join(", ") || "Similar structure"}
                                  </small>
                                </p>
                              ))}
                            </details>
                          )}
                          {c.index > 0 && (
                            <button
                              type="button"
                              className="secondary small"
                              disabled={locked}
                              onClick={() => apply(c.title)}
                            >
                              Use this opening
                            </button>
                          )}
                        </div>
                      ))}
                  </>
                )}
                {!test?.passed && !!result.candidates[0].peers.length && (
                  <details>
                    <summary>Similar past openings</summary>
                    {result.candidates[0].peers.map((p, i) => (
                      <p key={i} className={css.copy}>
                        {p.title}
                        <br />
                        <small>
                          {number(p.rate)} / 1,000 · {number(p.reach)} reached ·{" "}
                          {p.common.join(", ") || "Similar structure"}
                        </small>
                      </p>
                    ))}
                  </details>
                )}
              </>
            )}
            {!test?.passed && data.fit.length > 1 && (
              <details>
                <summary>Compare openings for reader fit</summary>
                <small>
                  Writing cues only. Fewer flags come first, then more matches
                  to your reader’s language and concerns.
                </small>
                {data.fit.map((f) => (
                  <div className={css.candidate} key={f.index}>
                    <strong>{f.index ? "Alternative" : "Current"}</strong>
                    <p>{f.title}</p>
                    {[...f.flags, ...f.matches].map((t) => (
                      <small key={t}>{t}</small>
                    ))}
                    {!f.flags.length && !f.matches.length && (
                      <small>No distinctive wording match.</small>
                    )}
                    {f.index > 0 && (
                      <button
                        type="button"
                        className="secondary small"
                        disabled={locked}
                        onClick={() => apply(f.title)}
                      >
                        Use this opening
                      </button>
                    )}
                  </div>
                ))}
              </details>
            )}
            {data.outcomes && (
              <div className={css.evidence}>
                <strong>Recorded business outcomes</strong>
                {data.range && (
                  <p>
                    At typical reach, historical rates imply about{" "}
                    {number(
                      (data.range.central * data.outcomes.leads) /
                        data.outcomes.reach,
                    )}{" "}
                    leads and{" "}
                    {number(
                      (data.range.central * data.outcomes.bookings) /
                        data.outcomes.reach,
                    )}{" "}
                    bookings.{" "}
                    {data.outcomes.qualified !== undefined &&
                      number(data.outcomes.qualified) +
                        " qualified leads per 1,000 reached."}{" "}
                    Treat these as planning scenarios.
                  </p>
                )}
                <p>
                  {data.outcomes.leads} leads · {data.outcomes.bookings}{" "}
                  bookings across {data.outcomes.count} tracked posts with{" "}
                  {number(data.outcomes.reach)} total post reach. These counts
                  describe past posts only.
                </p>
              </div>
            )}
            <div className={css.advice}>
              <strong>
                {draft.intent} · {data.reader}
              </strong>
              <small>
                Copy review · English wording cues, separate from the forecast
              </small>
              <ul>
                {data.guidance.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <details>
              <summary>What this measures</summary>
              <p className="hint">
                Uses up to 200 posts from the last year for this profile.
                Workspace drafts use unassigned results only. Engagement adds
                likes, comments, saves and shares. Each historical test uses
                only measurements recorded before that post. Ordering compares
                how far posts land above or below their own median. A leading
                line must beat the next supported option by more than the
                model’s average error.
              </p>
              <p className="hint">
                The range shows past results. The model cannot see your footage,
                watch time, audience distribution or future sales. Check that
                Performance titles match your actual first lines.
              </p>
            </details>
            <Link href="/performance" className="blue">
              Review performance history →
            </Link>
          </>
        )}
      </div>
    </details>
  );
}
