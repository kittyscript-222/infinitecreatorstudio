"use client";
import {
  Clapperboard,
  Download,
  LayoutGrid,
  Lightbulb,
  RotateCcw,
} from "lucide-react";
import css from "./director.module.css";
import { openingIssue, sendOpening } from "@/lib/creative-transfer";
import { useRouter, useSearchParams } from "next/navigation";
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
const goals = {
  Engagement: "Ask a question people can answer from experience.",
  Saves: "Promise a useful step readers will want to revisit.",
  Shares: "Describe a moment someone will recognize in a friend.",
};
const examples = {
  Engagement: [
    "I deleted my first reel six times. What stopped you?",
    "Camera shy? What would you film without showing your face?",
  ],
  Saves: [
    "I lit this entire reel with one kitchen window.",
    "No studio lights? Save these three window setups.",
  ],
  Shares: [
    "My friend recorded fourteen takes before breakfast.",
    "Know someone waiting for a perfect first take?",
  ],
};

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
  const query = useSearchParams();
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
  const [choice, setGoal] = useState<Goal>();
  const goal = choice ?? initial;
  const [network, setNetwork] = useState("");
  const [source, setSource] = useState("");
  const [commercial, setCommercial] = useState(false);
  const [pairs, save] = useState<Record<string, string[]>>({});
  const [showExample, setShowExample] = useState(false);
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
  const pick =
    source === "start"
      ? undefined
      : (candidates.find((p) => p.id === source) ?? candidates[0]);
  const key = pick?.id ?? "start";
  const isSample = !pick && showExample;
  const hooks = isSample ? examples[goal] : (pairs[key] ?? ["", ""]);
  function setHooks(next: string[]) {
    notify("");
    if (isSample) setShowExample(false);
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
  const blank = hooks.every((h) => !h.trim());
  const brief = [
    ...(pick
      ? [
          "Source · " + pick.title,
          pick.network + " · " + pick.format + " · " + goal,
          "Benchmark · " +
            pick.baseline.toFixed(2) +
            "% per reach across " +
            pick.count +
            " other posts",
        ]
      : ["New idea · " + goal, goals[goal]]),
    "Test · " + test,
    ...hooks.flatMap((h, i) =>
      h.trim() ? [(i ? "B" : "A") + " · " + h.trim()] : [],
    ),
    "Record both results at the same age and compare " +
      goal.toLowerCase() +
      " per reach.",
  ].join("\n\n");
  return (
    <section id="lab" className={css.lab}>
      <div className={css.step}>
        <span aria-hidden>1</span>
        <h2>Choose a goal</h2>
      </div>
      <div className={css.filters}>
        <label>
          Optimize for
          <select
            value={goal}
            onChange={(e) => {
              setGoal(e.target.value as Goal);
              if (source !== "start") setSource("");
            }}
          >
            {(["Engagement", "Shares", "Saves"] as const).map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        {posts.length > 0 && (
          <label>
            Source platform
            <select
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
          </label>
        )}
        {candidates.length > 0 && (
          <label className={css.source}>
            Source post
            <select
              value={pick?.id ?? "start"}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="start">Start from scratch</option>
              {candidates.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.network} · {p.format} · {p.title.slice(0, 75)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className={css.tip}>
          <Lightbulb size={19} aria-hidden />
          <span>{goals[goal]}</span>
        </div>
      </div>
      {outcomes && candidates.length > 1 && (
        <label className="check">
          <input
            type="checkbox"
            checked={commercial}
            onChange={(e) => {
              setCommercial(e.target.checked);
              setSource("");
            }}
          />
          Prioritize bookings, then leads
        </label>
      )}
      {pick && (
        <div className={css.sourceCard}>
          <div className="eyebrow blue">
            Selected post · {pick.network} · {pick.format}
          </div>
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
              A similar title ran in the past three weeks. Use a different case
              or choose another post.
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
              Median {goal.toLowerCase()} per reach with the suggested approach
              was {signal.high.toFixed(2)}% ({signal.n} posts) versus{" "}
              {signal.low.toFixed(2)}% ({signal.m} posts). Test this pattern
              with your next post.
            </p>
          )}
          <div className="actions-inline">
            <Link href={"/week?post=" + pick.id}>Plan a sequence →</Link>
            <Link href={"/carousels?expand=" + pick.id}>Build carousel →</Link>
            <Link href={"/reels?expand=" + pick.id}>Script a reel →</Link>
          </div>
        </div>
      )}
      <details className={css.explainer}>
        <summary>
          {candidates.length
            ? "How are posts recommended?"
            : "How can I use a past post?"}
        </summary>
        <p>
          You can write from scratch now. To get recommendations, add four posts
          in the same format on one platform. Each needs a title of at least two
          words, 100 accounts reached and 1–90 days of history.
        </p>
        <p>
          We suggest posts above the typical rate for your goal or with recorded
          leads, bookings or sales. We give smaller audiences and repeated
          topics less weight. A title pattern needs four posts per group and
          must hold up after removing each side’s most favorable example.
        </p>
        <Link href="/performance">Review posts in Performance →</Link>
      </details>
      <div className={css.hookHeader}>
        <div className={css.step}>
          <span aria-hidden>2</span>
          <h2>Hook Lab</h2>
        </div>
        {pick && !hooks[0] ? (
          <button
            className="secondary small"
            onClick={() => setHooks([pick.title.slice(0, 260), hooks[1]])}
          >
            Use original title for A
          </button>
        ) : (
          !pick &&
          (blank || isSample) && (
            <button
              className={isSample ? "secondary small" : "small"}
              onClick={() => {
                notify("");
                setShowExample(!isSample);
              }}
            >
              {isSample ? (
                <RotateCcw size={16} aria-hidden />
              ) : (
                <Lightbulb size={16} aria-hidden />
              )}
              {isSample ? "Clear example" : "Try an example"}
            </button>
          )
        )}
      </div>
      <p>
        Write an opening in 11 words or fewer. Try a second version to compare
        scores, then choose one for a carousel or reel.
      </p>
      <div className={css.hooks}>
        {hooks.map((hook, i) => {
          const review = reviews[i];
          const issue = hook.trim() && openingIssue(hook);
          const line = sourceLine(i ? objections : stories, pick?.title ?? "");
          const actual =
            pick &&
            observedOpening(posts, hook, pick.network, pick.format, goal, now);
          return (
            <div key={i} className={css.hook}>
              <label>
                <span className={css.hookLabel}>
                  <b>{i ? "B" : "A"}</b>
                  {i ? "Answer an objection" : "Start with a scene"}
                </span>
                <textarea
                  aria-invalid={!!issue}
                  aria-describedby={issue ? "issue-" + i : undefined}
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
                      ? "What would you say to someone who feels stuck?"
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
              <div className={css.count}>
                <span>
                  {hook.trim() ? hook.trim().split(/\s+/).length : 0}/11 words
                </span>
                <span>{hook.trim().length}/240 characters</span>
              </div>
              {issue && (
                <p className={css.issue} id={"issue-" + i}>
                  {issue}
                </p>
              )}
              {actual && (
                <p className="hint">
                  Exact title match · {actual.count} eligible posts ·{" "}
                  {actual.median.toFixed(2)}% median {goal.toLowerCase()} per
                  reach
                </p>
              )}
              {review && (
                <div role="status" className={css.feedback}>
                  <strong>Editing score · {review.score}/10</strong>
                  <div aria-hidden className={css.scale}>
                    {Array.from({ length: 10 }, (_, n) => (
                      <span key={n} data-filled={n < review.score} />
                    ))}
                  </div>
                  {[...review.flags, ...review.notes].map((n) => (
                    <p className="hint" key={n}>
                      {n}
                    </p>
                  ))}
                </div>
              )}
              {hook.trim() && !issue && (
                <div className={css.actions}>
                  {(["carousel", "reel"] as const).map((kind) => (
                    <button
                      className={
                        kind === "carousel" ? "small" : "secondary small"
                      }
                      key={kind}
                      onClick={() => transfer(kind, hook)}
                    >
                      {kind === "carousel" ? (
                        <LayoutGrid size={16} aria-hidden />
                      ) : (
                        <Clapperboard size={16} aria-hidden />
                      )}
                      Use {i ? "B" : "A"} in a {kind}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {failure && <p role="alert">{failure}</p>}
      {reviews.every(Boolean) && (
        <p>
          {hooks[0].trim().toLowerCase() === hooks[1].trim().toLowerCase()
            ? "Both openings are identical. Change one element."
            : reviews[0]?.score === reviews[1]?.score
              ? "Both score equally. Test them against the same goal."
              : "Edit " +
                (reviews[0]!.score < reviews[1]!.score ? "A" : "B") +
                " first using the suggestions above."}
        </p>
      )}
      <details className={css.explainer}>
        <summary>How does the score work?</summary>
        <p>
          Write at least two words for feedback. The checklist starts at 8/10.
          Each suggestion to fix costs two points. A match with your audience’s
          language or a title experiment adds one point. Use this to edit the
          line. Actual engagement depends on the whole post.
        </p>
        <p>
          Save stories and objections in <a href="#brain">Brand Brain</a> to use
          them as starting points here.
        </p>
      </details>
      {(pick || !blank) && (
        <div className={css.footer}>
          <span>
            Download a copy before leaving this page. Your openings stay here
            while you switch tools.
          </span>
          <button
            type="button"
            className="secondary small"
            onClick={() =>
              download(
                new Blob([brief], {
                  type: "text/plain;charset=utf-8",
                }),
                "creative-brief.txt",
              )
            }
          >
            <Download size={16} aria-hidden /> Download brief and openings
          </button>
        </div>
      )}
      {pick &&
        outcomes &&
        (query.get("post") === pick.id ? (
          <a href="#results">Review post outcomes →</a>
        ) : (
          <Link href={"/director?post=" + pick.id + "#results"}>
            Review post outcomes →
          </Link>
        ))}
    </section>
  );
}
