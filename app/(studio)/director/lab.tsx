"use client";
import { openingIssue, sendOpening } from "@/lib/creative-transfer";
import { useRouter } from "next/navigation";
import { reportFailure } from "@/lib/failures";
import Link from "next/link";
import { useState, useMemo } from "react";
import { download } from "@/lib/render";
import {
  pattern,
  shortlist,
  reviewOpening,
  observedOpening,
  sourceLine,
} from "@/lib/editorial-lab";
import type { Post } from "@/lib/week";
import type { Brain, Outcomes, Watch } from "@/lib/intelligence";

type Goal = Brain["goal"];
export default function Lab({
  workspace,
  user,
  brand,
  posts,
  initial,
  now,
  language,
  avoid,
  stories,
  objections,
  watch,
  outcomes,
  sales,
}: {
  workspace: string;
  user: string;
  brand?: string;
  posts: Post[];
  initial: Goal;
  now: Date;
  language: string;
  avoid: string;
  stories: string;
  objections: string;
  watch: Watch;
  outcomes: Outcomes | null;
  sales: { id: string; amount: number; currency: string; count: number }[];
}) {
  const router = useRouter();
  const [failure, notify] = useState("");
  function transfer(kind: "carousel" | "reel", line: string) {
    try {
      const nonce = sendOpening(
        sessionStorage,
        { workspace, user, brand, kind, post: pick?.id },
        line,
      );
      router.push(
        "/" + kind + "s?opening=" + nonce + (pick ? "&expand=" + pick.id : ""),
      );
    } catch (error) {
      reportFailure("shelf.read", error);
      notify("This tab couldn’t transfer the opening. Copy it before leaving.");
    }
  }
  const [goal, setGoal] = useState(initial);
  const [network, setNetwork] = useState("");
  const [source, setSource] = useState("");
  const [commercial, setCommercial] = useState(false);
  const [pairs, save] = useState<Record<string, string[]>>({});
  const candidates = useMemo(
    () => shortlist(posts, goal, now, outcomes, watch, sales),
    [posts, goal, now, outcomes, watch, sales],
  ).filter((p) => !network || network === p.network);
  if (commercial)
    candidates.sort(
      (a, b) =>
        (b.outcome?.bookings ?? 0) - (a.outcome?.bookings ?? 0) ||
        (b.outcome?.leads ?? 0) - (a.outcome?.leads ?? 0),
    );
  const pick = candidates.find((p) => p.id === source) ?? candidates[0];
  const key = pick?.id ?? "start";
  const hooks = pairs[key] ?? ["", ""];
  function setHooks(next: string[]) {
    save((prev) => ({ ...prev, [key]: next }));
  }
  const signal = pick && pattern(posts, pick.network, pick.format, goal, now);
  const recent = posts
    .filter((p) => !pick || p.platform === pick.network)
    .map((p) => p.title);
  const reviews = hooks.map((h) =>
    reviewOpening(h, recent, language, avoid, signal),
  );
  const idea = pick?.reference;
  const test = signal
    ? (signal.include ? "Try a " : "Avoid a ") +
      signal.name +
      " in the first line."
    : "Change only the first line. Keep the body and call to action constant.";
  const brief = pick
    ? [
        "Source · " + pick.title,
        pick.network + " · " + pick.format + " · " + goal,
        "Benchmark · " +
          pick.baseline.toFixed(2) +
          "% per reach across " +
          pick.count +
          " other posts",
        "Test · " + test,
        ...hooks.flatMap((h, i) =>
          h.trim() ? [(i ? "B" : "A") + " · " + h.trim()] : [],
        ),
        "Record both results at the same age and compare " +
          goal.toLowerCase() +
          " per reach.",
      ].join("\n\n")
    : "";
  return (
    <section className="fields" id="lab">
      <div className="eyebrow blue">Today · Creative brief</div>
      <h2>Choose a post to revisit</h2>
      <div className="actions-inline">
        <select
          aria-label="Optimize for"
          value={goal}
          onChange={(e) => {
            setGoal(e.target.value as Goal);
            setSource("");
          }}
        >
          {(["Engagement", "Shares", "Saves"] as const).map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select
          aria-label="Source platform"
          value={network}
          onChange={(e) => {
            setNetwork(e.target.value);
            setSource("");
          }}
        >
          <option value="">All platforms</option>
          {[...new Set(posts.map((p) => p.platform))].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        {outcomes && (
          <button
            className="small secondary"
            aria-pressed={commercial}
            onClick={() => {
              setCommercial(!commercial);
              setSource("");
            }}
          >
            {commercial ? "Bookings first ✓" : "Prioritize bookings"}
          </button>
        )}
      </div>
      {pick ? (
        <>
          <label style={{ minWidth: 0 }}>
            Source post
            <select
              style={{ width: "100%", minWidth: 0 }}
              value={pick.id}
              onChange={(e) => setSource(e.target.value)}
            >
              {candidates.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.network} · {p.format} · {p.title.slice(0, 75)}
                </option>
              ))}
            </select>
          </label>
          <div className="panel fields">
            <strong>{pick.title}</strong>
            <div className="actions-inline">
              <span className="chip">{pick.age} days ago</span>
              <span className="chip">
                {goal} · {pick.value.toFixed(2)}%
              </span>
              <span>
                Typical · {pick.baseline.toFixed(2)}% across {pick.count} other{" "}
                {pick.network} {pick.format} posts
              </span>
            </div>
            {pick.orders.map((order) => (
              <p key={order.currency}>
                Attributed sales · {order.count} orders ·{" "}
                {new Intl.NumberFormat("en-US", {
                  style: "currency",
                  currency: order.currency,
                }).format(order.amount / 100)}
              </p>
            ))}
            {pick.outcome && (
              <p>
                Recorded separately · {pick.outcome.leads} leads ·{" "}
                {pick.outcome.bookings} bookings · USD{" "}
                {pick.outcome.external.toFixed(2)} outside sales
              </p>
            )}
            {pick.repeated && (
              <p>
                A similar title ran in the past three weeks. Use a different
                case or choose another post.
              </p>
            )}
            {idea && (
              <p>
                Also on your watchlist · {idea.creator} reached{" "}
                {idea.lift.toFixed(1)}× their baseline on a title sharing “
                {idea.common.slice(0, 4).join("”, “")}”. Use your own evidence.
              </p>
            )}
            <strong>{test}</strong>
            {signal && (
              <p>
                Median {goal.toLowerCase()} per reach with the suggested
                approach was {signal.high.toFixed(2)}% ({signal.n} posts) versus{" "}
                {signal.low.toFixed(2)}% ({signal.m} posts). This is a pattern
                to test, not a prediction.
              </p>
            )}
            <div className="actions-inline">
              <Link href={"/week?post=" + pick.id}>Plan a sequence →</Link>
              <Link href={"/carousels?expand=" + pick.id}>
                Build carousel →
              </Link>
              <Link href={"/reels?expand=" + pick.id}>Script a reel →</Link>
            </div>
          </div>
        </>
      ) : (
        <p>
          Start with a customer question below. Recommendations need four
          comparable posts in the past 90 days, each at least a day old with 100
          reach, and an above-median result or recorded outcome.{" "}
          <Link href="/performance">Review results →</Link>
        </p>
      )}
      <details>
        <summary>How sources are chosen</summary>
        <p>
          We compare each post with the median of its platform and format peers.
          Smaller audiences get less weight. Recent repeats move down. Bookings
          first sorts by recorded bookings, then leads. A title pattern needs
          four posts per group and must hold up after removing each side’s most
          favorable example.
        </p>
      </details>
      <h3>Hook lab</h3>
      {pick && (
        <div className="actions-inline">
          <button
            className="secondary small"
            disabled={!!hooks[0]}
            onClick={() => setHooks([pick.title.slice(0, 260), hooks[1]])}
          >
            Use original as control
          </button>
          {pick.outcome !== undefined && (
            <Link href={"/director?post=" + pick.id + "#results"}>
              Review outcomes →
            </Link>
          )}
        </div>
      )}
      <p className="hint">
        Test two openings for the same piece. Keep a detail the reader can
        picture. Scores are an editing checklist, not expected engagement. These
        notes reset when you leave. Choose an opening to take it into a draft in
        this tab.
      </p>
      {failure && <p role="alert">{failure}</p>}
      <div className="pair">
        {hooks.map((hook, i) => {
          const review = reviews[i];
          const line = sourceLine(i ? objections : stories, pick?.title ?? "");
          const actual =
            pick &&
            observedOpening(posts, hook, pick.network, pick.format, goal, now);
          return (
            <div key={i} className="fields">
              <label>
                {i ? "B · Answer an objection" : "A · Start in a scene"}
                <textarea
                  maxLength={260}
                  value={hook}
                  onChange={(e) =>
                    setHooks(
                      hooks.map((h, j) => (i === j ? e.target.value : h)),
                    )
                  }
                  placeholder={
                    (i ? objections : stories).slice(0, 140) ||
                    (i
                      ? "What nearly stopped them?"
                      : "Where were you when something changed?")
                  }
                />
              </label>
              {line && !hook && (
                <button
                  className="secondary small"
                  onClick={() =>
                    setHooks(hooks.map((h, j) => (i === j ? line : h)))
                  }
                >
                  {i ? "Pull an objection" : "Pull a scene"} from Brand Brain
                </button>
              )}
              {hook.trim() &&
                (openingIssue(hook) ? (
                  <p className="hint">{openingIssue(hook)}</p>
                ) : (
                  <div className="actions-inline">
                    {(["carousel", "reel"] as const).map((kind) => (
                      <button
                        className="secondary small"
                        key={kind}
                        onClick={() => transfer(kind, hook)}
                      >
                        Use {i ? "B" : "A"} in a {kind} →
                      </button>
                    ))}
                  </div>
                ))}
              {actual && (
                <p className="hint">
                  Exact title match · {actual.count} eligible posts ·{" "}
                  {actual.median.toFixed(2)}% median {goal.toLowerCase()} per
                  reach
                </p>
              )}
              {review && (
                <div role="status">
                  <strong>
                    {review.score}/10 · {review.words} words
                  </strong>
                  {[...review.flags, ...review.notes].map((n) => (
                    <p className="hint" key={n}>
                      {n}
                    </p>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {reviews.every(Boolean) && (
        <p>
          {hooks[0].trim().toLowerCase() === hooks[1].trim().toLowerCase()
            ? "Both openings are identical. Change one element."
            : reviews[0]?.score === reviews[1]?.score
              ? "Both score equally. Test them against the same goal."
              : "Edit " +
                (reviews[0]!.score < reviews[1]!.score ? "A" : "B") +
                " first. Review its flags above."}
        </p>
      )}
      {(brief || hooks.some((h) => h.trim())) && (
        <button
          type="button"
          className="secondary small"
          onClick={() =>
            download(
              new Blob([brief || hooks.join("\n\n")], {
                type: "text/plain;charset=utf-8",
              }),
              "creative-brief.txt",
            )
          }
        >
          Download brief and openings ↓
        </button>
      )}
    </section>
  );
}
