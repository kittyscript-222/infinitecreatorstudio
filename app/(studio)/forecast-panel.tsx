"use client";
import { useState } from "react";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import type { Draft } from "@/lib/ai/model";
import { goals, type Goal } from "@/lib/post-forecast";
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
  const [goal, choose] = useState<Goal>("Engagement");
  const [candidate, write] = useState("");
  const [saved, save] = useState<{ key: string; data: Result }>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const { lines, caption, avatarId } = draft;
  const request = {
    workspace,
    piece,
    account,
    goal,
    candidate,
    lines,
    caption,
    avatarId,
  };
  const key = JSON.stringify(request);
  const data = saved?.key === key ? saved.data : undefined;
  const result = data?.report;
  const test = result?.test;
  const problem = candidate.trim() ? openingIssue(candidate) : "";
  async function run() {
    wait(true);
    warn("");
    save(undefined);
    try {
      const outcome = await evaluateDraft(request);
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
        {problem && <small>{problem}</small>}
        <button
          type="button"
          disabled={busy || !!problem || draft.brandId !== account}
          onClick={run}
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
        {data && (
          <>
            <div className="eyebrow">
              {data.owner} · {draft.platform} · {data.format}
            </div>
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
                    Middle half of {data.count} posts · {number(result.low)}–
                    {number(result.high)} per 1,000. First eligible measurement{" "}
                    {data.week ? "1–7" : "over 7 to 90"} days after posting.
                  </p>
                </>
              ) : (
                <>
                  <strong>
                    Building your baseline · {data.count} of 8 comparable posts
                  </strong>
                  <p className="hint">
                    Record results at 1–7 days for the same account, platform
                    and format. Each needs 100 reach. Older measurements form a
                    separate group. You can still review the copy below.
                  </p>
                </>
              )}
            </div>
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
                    {test.pairs > 0 && (
                      <p>
                        Relative order · {Math.round(test.order * 100)}% across{" "}
                        {test.pairs} pairs. Tied estimates get half credit.
                      </p>
                    )}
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
                        ? "No clear winner"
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
                          {c.index > 0 && c.supported && (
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
                {!!result.candidates[0].peers.length && (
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
