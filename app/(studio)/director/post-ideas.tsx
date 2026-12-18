"use client";
import { useRef, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Clapperboard, LayoutGrid, RotateCw, Sparkles } from "lucide-react";
import { createDraft, checkDraftRequest } from "../create";
import { costs } from "@/lib/credits";
import { reportFailure } from "@/lib/failures";
import { paths } from "@/lib/ai/model";
import type { PostIdea } from "@/lib/post-ideas";
import type { DirectorPlan } from "@/lib/director-plan";
import type { Decision } from "@/lib/intelligence";
import { updateDirector } from "./save";
import css from "./director.module.css";

type Format = "carousel" | "reel";
type Job = { kind: Format; key: string };
export default function PostIdeas({
  ideas,
  plan,
  revision,
  workspace,
  user,
  account,
  ai,
  balance,
  offers,
}: {
  ideas: PostIdea[];
  plan: DirectorPlan;
  revision: number;
  workspace: string;
  user: string;
  account?: string;
  ai: boolean;
  balance: number;
  offers: { id: string; name: string }[];
}) {
  const router = useRouter();
  const query = useSearchParams();
  const [position, shift] = useState(-1);
  const browsing = position >= 0;
  const [date, selectDate] = useState("");
  const day =
    plan.days.find((d) => d.date === date) ??
    plan.days.find((d) => d.pick) ??
    plan.days[0];
  const pick = browsing ? undefined : day.pick;
  const { mix, total, target, lastSkip } = plan;
  async function decide(entry: Decision, remove = false) {
    if (working.current) return;
    working.current = true;
    selectDate(day.date);
    wait("choice");
    say("");
    try {
      const data = new FormData();
      for (const [name, value] of Object.entries(entry)) data.set(name, value);
      data.set("section", "decisions");
      data.set("revision", String(revision));
      if (remove) data.set("remove", "1");
      const result = await updateDirector(workspace, account ?? "", data);
      if (result !== "Saved") say(result);
    } catch (error) {
      reportFailure("director.save", error);
      say("Couldn’t confirm your choice. Refresh before trying again.");
    } finally {
      working.current = false;
      wait("");
    }
  }
  const offset = position < ideas.length ? position : 0;
  const [preferAI, setPaid] = useState(true);
  const paid = preferAI && ai && balance >= costs.carousel;
  const [offer, choose] = useState<Record<string, string>>({});
  const [busy, wait] = useState("");
  const [message, say] = useState("");
  const [pending, remember] = useState<Job | null>();
  const working = useRef(false);
  const slot = ["director-request", workspace, user, account ?? "all"].join(
    ":",
  );
  useEffect(() => {
    try {
      const job = JSON.parse(sessionStorage.getItem(slot) ?? "null");
      if (
        job &&
        (job.kind === "carousel" || job.kind === "reel") &&
        typeof job.key === "string"
      ) {
        remember(job);
        return;
      }
    } catch (e) {
      reportFailure("shelf.read", e);
    }
    remember(null);
  }, [slot]);
  function store(job: Job | null) {
    remember(job);
    try {
      if (job) sessionStorage.setItem(slot, JSON.stringify(job));
      else sessionStorage.removeItem(slot);
    } catch (e) {
      reportFailure("shelf.write", e);
    }
  }
  const [opening, setOpening] = useState("");
  function open(job: Job, id: string) {
    setOpening(paths[job.kind] + "/" + id);
    router.push(paths[job.kind] + "/" + id);
    store(null);
  }
  async function recover(job: Job) {
    if (working.current) return;
    working.current = true;
    wait("check");
    say("");
    try {
      const status = await checkDraftRequest(workspace, job.key, job.kind);
      if (status.state === "done") {
        open(job, status.result);
        return;
      }
      if (status.state === "unknown" || status.state === "pending") {
        say(
          "Check again shortly. You can also look for the draft in My content.",
        );
      } else {
        store(null);
        say(
          status.state === "failed"
            ? "This draft didn’t finish. You can try again."
            : "This draft is no longer available.",
        );
      }
    } catch (e) {
      reportFailure("shelf.status", e);
      say("Unable to check the draft. Try again when connected.");
    } finally {
      working.current = false;
      wait("");
    }
  }
  async function build(
    idea: PostIdea,
    kind: Format,
    tag: string,
    offerId?: string,
  ) {
    if (working.current || pending !== null) return;
    working.current = true;
    wait(tag);
    say("");
    try {
      const job = { kind, key: crypto.randomUUID() };
      store(job);
      const reply = await createDraft(workspace, {
        ...job,
        account,
        director: pick ? { date: day.date, key: pick.key } : undefined,
        topic: idea.topic,
        sourceId: idea.sourceId,
        starterId: idea.starterId,
        platform: idea.platform,
        mode: idea.mode,
        intent: idea.intent,
        offerId,
        ai: paid,
        count: idea.starterId ? 6 : 8,
      });
      if ("result" in reply) {
        open(job, reply.result);
        return;
      }
      if (!reply.pending) store(null);
      say(reply.error);
    } catch (e) {
      reportFailure("draft.create", e);
      say("Connection interrupted. Check the draft before trying again.");
    } finally {
      working.current = false;
      wait("");
    }
  }
  const disabled = !!busy || pending !== null || !!opening;
  const visible = browsing
    ? ideas.slice(offset, offset + 3)
    : pick
      ? [pick.idea]
      : [];
  const costControl = (
    <div className={css.cost}>
      {ai && balance >= costs.carousel ? (
        <label className="check">
          <input
            type="checkbox"
            checked={paid}
            disabled={disabled}
            onChange={(e) => setPaid(e.target.checked)}
          />{" "}
          Write with Claude · {costs.carousel} credits per draft
        </label>
      ) : null}
      <span>
        {paid
          ? "Uncheck for a free template."
          : "Free template · No credits used."}{" "}
        {ai && balance < costs.carousel
          ? "Claude needs " + costs.carousel + " credits."
          : ""}
      </span>
    </div>
  );
  return (
    <div id="lab" className={css.ideas}>
      <div className={css.toolbar}>
        <h2>{browsing ? "More post ideas" : "Your next 7 days"}</h2>
        <div className={css.switcher}>
          {browsing && (
            <button
              disabled={disabled}
              className="small secondary"
              onClick={() => shift(-1)}
            >
              Back to plan
            </button>
          )}
          <button
            className="secondary small"
            disabled={disabled}
            onClick={() => {
              shift(!browsing || offset + 3 >= ideas.length ? 0 : offset + 3);
              say("");
            }}
          >
            <RotateCw size={15} aria-hidden />{" "}
            {browsing && offset + 3 >= ideas.length
              ? "Back to first ideas"
              : "More ideas"}
          </button>
        </div>
      </div>
      {!browsing && (
        <>
          <div className={css.days} role="group" aria-label="Seven-day plan">
            {plan.days.map((d, i) => (
              <button
                key={d.date}
                disabled={disabled}
                aria-pressed={day.date === d.date}
                aria-label={
                  (i === 0 ? "Today, " : "") +
                  d.label +
                  ", " +
                  d.status +
                  (d.intent ? ", " + d.intent : "") +
                  (d.title ? ", " + d.title : "")
                }
                onClick={() => {
                  selectDate(d.date);
                  say("");
                }}
              >
                <span>
                  {i === 0 ? "Today" : d.label.slice(0, 3)}{" "}
                  <b>{d.date.slice(-2)}</b>
                </span>
                <small>{d.status === "Suggested" ? d.intent : d.status}</small>
              </button>
            ))}
          </div>
          <div className={css.summary}>
            <strong>
              {day.label} · {plan.zone}
            </strong>
            <span>
              {total
                ? "Last 30 days · " +
                  mix.Grow +
                  " Grow · " +
                  mix.Brand +
                  " Brand · " +
                  mix.Sell +
                  " Sell"
                : "No tagged posts in the last 30 days"}
            </span>
          </div>
          {!pick && (
            <div className={css.idea}>
              <div className="eyebrow">
                {day.status === "Open" ? "Open day" : day.status}
              </div>
              <h3>{day.title ?? "No new suggestions for this day"}</h3>
              {day.href && <Link href={day.href}>Open draft →</Link>}
              {day.status === "Open" ? (
                <Link href="/trends">Find ideas in Trend Radar →</Link>
              ) : day.status === "Posted" ? (
                <Link href="/performance">Review performance →</Link>
              ) : (
                <Link
                  href={
                    "/planner?date=" +
                    day.date +
                    (day.href ? "&piece=" + day.href.split("/").pop() : "")
                  }
                >
                  {day.href ? "Plan this draft" : "View in calendar"} →
                </Link>
              )}
            </div>
          )}
        </>
      )}
      {browsing && costControl}
      {pending && !busy && (
        <div className={css.recovery}>
          A draft may already be in progress.
          <button className="small" onClick={() => recover(pending)}>
            Check draft
          </button>
          <Link href="/content">My content</Link>
          <button
            className="small secondary"
            onClick={() => {
              store(null);
              say("");
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      {opening && (
        <p role="status">
          Draft ready. <Link href={opening}>Open draft →</Link>
        </p>
      )}
      {message && <p role="alert">{message}</p>}
      <div className={pick ? css.featured : css.cards} aria-live="polite">
        {visible.map((idea) => {
          const key = idea.sourceId ?? idea.post ?? idea.topic;
          const offerId =
            offer[key] ?? offers.find((x) => x.id === idea.offerId)?.id;
          const sell = idea.intent === "Sell";
          return (
            <article className={css.idea} key={key}>
              <div className={css.copy}>
                <div className={css.origin}>
                  <span>{idea.origin}</span>
                  {idea.platform} · {idea.intent}
                </div>
                <h3>{idea.title}</h3>
                <p>{idea.detail}</p>
                {idea.reasoning && (
                  <details className="inset">
                    <summary>Why this idea and format?</summary>
                    <p>{idea.reasoning.aim}</p>
                    <p>{idea.reasoning.format}</p>
                    {idea.reasoning.hits.length ? (
                      <>
                        <small>Topic matches across this profile</small>
                        {idea.reasoning.hits.map((line) => (
                          <p key={line}>{line}</p>
                        ))}
                      </>
                    ) : (
                      <small>
                        Try this as a fresh topic. No strong overlap with your
                        current sources.
                      </small>
                    )}
                  </details>
                )}
                {idea.link && (
                  <a href={idea.link} target="_blank" rel="noreferrer">
                    View trend source ↗
                  </a>
                )}
                {idea.post &&
                  (query.get("post") === idea.post ? (
                    <a href="#results">Review post outcomes →</a>
                  ) : (
                    <Link href={"/director?post=" + idea.post + "#results"}>
                      Review post outcomes →
                    </Link>
                  ))}
                {pick && (
                  <>
                    <div className={css.why}>
                      <strong>Why this post</strong>
                      <p>{pick.reason}</p>
                      <strong>
                        {pick.format === "reel"
                          ? "Try a reel"
                          : "Try a carousel"}
                      </strong>
                      <p>{pick.evidence}</p>
                      {pick.topicNote && (
                        <details>
                          <summary>Recent topic history & next test</summary>
                          <p>{pick.topicNote}</p>
                          {pick.experiment && <p>{pick.experiment}</p>}
                          <Link href="/performance">See post results →</Link>
                        </details>
                      )}
                    </div>
                    <div className={css.switcher}>
                      <button
                        className="small secondary"
                        disabled={disabled}
                        onClick={() =>
                          decide(
                            { key: pick.key, date: day.date, action: "keep" },
                            day.status === "Kept",
                          )
                        }
                      >
                        {day.status === "Kept"
                          ? "Unpin idea"
                          : "Keep for this day"}
                      </button>
                      <button
                        className="small secondary"
                        disabled={disabled}
                        onClick={() =>
                          decide({
                            key: pick.key,
                            date: plan.days[0].date,
                            action: "skip",
                          })
                        }
                      >
                        Skip idea
                      </button>
                    </div>
                  </>
                )}
              </div>
              <div className={css.create}>
                {pick && costControl}
                {sell &&
                  (offers.length ? (
                    <label>
                      Promote an offer
                      <select
                        disabled={disabled}
                        value={offerId ?? ""}
                        onChange={(e) =>
                          choose({ ...offer, [key]: e.target.value })
                        }
                      >
                        <option value="">Choose an offer</option>
                        {offers.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <Link href="/offers">
                      Add an offer for this sales post →
                    </Link>
                  ))}
                {(pick?.format === "reel"
                  ? (["reel", "carousel"] as const)
                  : (["carousel", "reel"] as const)
                ).map((kind) => {
                  const Icon = kind === "carousel" ? LayoutGrid : Clapperboard;
                  const tag = key + kind;
                  return (
                    <button
                      key={kind}
                      className={
                        kind === (pick?.format ?? "carousel")
                          ? "small"
                          : "secondary small"
                      }
                      disabled={disabled || (sell && !offerId)}
                      onClick={() => build(idea, kind, tag, offerId)}
                    >
                      <Icon size={17} aria-hidden />
                      {busy === tag
                        ? "Creating draft…"
                        : kind === "carousel"
                          ? "Create carousel"
                          : "Write reel script"}
                      {paid && <small>· {costs[kind]} cr</small>}
                    </button>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
      {!browsing && (
        <div className={css.note}>
          <span>
            {busy === "choice"
              ? "Saving choice…"
              : "Keeping an idea saves it here. Schedule it separately in Calendar."}
          </span>
          {lastSkip && (
            <button
              className="small secondary"
              disabled={disabled}
              onClick={() => decide(lastSkip, true)}
            >
              Undo last skip
            </button>
          )}
        </div>
      )}
      {!browsing && (
        <details className={css.explainer}>
          <summary>How this plan works</summary>
          <p>
            We aim for {target.Grow} Grow posts to reach new people,{" "}
            {target.Brand} Brand posts to show your perspective
            {target.Sell ? " and 2 Sell posts to introduce an offer" : ""} per
            seven suggestions.{" "}
            {target.Sell ? (
              ""
            ) : (
              <Link href="/offers">Add an offer to include sales posts.</Link>
            )}
          </p>
          <p>
            Recent tagged posts and your calendar show what’s missing. We
            compare past results, look for related topics your team approved or
            sent back, and pull in recent research and saved ideas. Studio picks
            fill gaps. Skip hides a suggestion for 30 days.
          </p>
          <p>
            We compare formats after at least three posts of each type on the
            same platform, each at least a day old with reach of 100 or more.
            Otherwise we suggest a format based on the idea.
          </p>
        </details>
      )}
      <div className={css.more}>
        <Sparkles size={17} aria-hidden />{" "}
        <span>
          Want more ideas for your niche?{" "}
          <Link href="/trends">Explore Trend Radar</Link> or{" "}
          <Link href="/ideas">open Idea Bank</Link>.
        </span>
      </div>
    </div>
  );
}
