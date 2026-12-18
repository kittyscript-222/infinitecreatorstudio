"use client";
import { relatedTerms } from "@/lib/idea-search";
import { discoveryOrder, preferences } from "@/lib/radar-order";
import { reportFailure } from "@/lib/failures";
import { useState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { RadarExample } from "@/lib/radar-topics";
import { saveRadar } from "../ideas/save";
import Link from "next/link";
import {
  Bookmark,
  RefreshCw,
  Camera,
  Music2,
  Flame,
  Sparkles,
  LayoutGrid,
  Radar,
} from "lucide-react";
import OpeningCheck from "../opening-check";
import { formats, openingReview, bestOpeningScore } from "@/lib/radar";
import { platform, intents, type Draft } from "@/lib/ai/model";
import type { pieces } from "@/lib/db/schema";
import { costs } from "@/lib/credits";
import "./radar.css";

type Channel = Draft["platform"];
const icons = { Instagram: Camera, TikTok: Music2 };
export function Research({
  topic,
  write,
  channel,
  choose,
  paid,
  setPaid,
  balance,
  ai,
  disabled,
  busy,
  intent,
  aim,
  offers,
  offer,
  select,
}: {
  topic: string;
  write: (v: string) => void;
  channel: Channel;
  choose: (v: Channel) => void;
  paid: boolean;
  setPaid: (v: boolean) => void;
  balance: number;
  ai: boolean;
  disabled: boolean;
  busy: boolean;
  intent: Draft["intent"];
  aim: (v: Draft["intent"]) => void;
  offers: { id: string; name: string }[];
  offer: string;
  select: (v: string) => void;
}) {
  return (
    <fieldset className="radar-search" disabled={busy}>
      <div className="radar-inputs">
        <input
          type="text"
          name="topic"
          aria-label="Research focus"
          placeholder="Optional focus, e.g. money blocks, sleep, burnout, client stories"
          value={topic}
          minLength={2}
          maxLength={1800}
          onChange={(e) => write(e.target.value)}
        />
        {platform.map((p) => (
          <button
            key={p}
            aria-pressed={channel === p}
            type="button"
            className={channel === p ? "" : "secondary"}
            onClick={() => choose(p)}
          >
            {p}
          </button>
        ))}
        <button disabled={disabled || (paid && balance < costs.trend)}>
          <Radar size={18} />
          {busy
            ? "Researching…"
            : paid
              ? "Research trends"
              : "Compare captions"}
        </button>
      </div>
      <div className="radar-meta">
        <span>
          {paid
            ? "Search the last 30 days of public web coverage with Claude. Use public topics only."
            : "Compare a topic with your imported caption samples for free."}
        </span>
        <details>
          <summary>
            {intent} · {paid ? costs.trend + " credits" : "Free"} · Options
          </summary>
          <div className="fields">
            {ai && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={paid}
                  onChange={(e) => setPaid(e.target.checked)}
                />
                Web research · {costs.trend} credits · {balance} available
              </label>
            )}
            <label>
              Goal
              <select
                value={intent}
                onChange={(e) => aim(e.target.value as Draft["intent"])}
              >
                {intents.map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </label>
            {intent === "Sell" &&
              (offers.length ? (
                <label>
                  Offer
                  <select
                    value={offer}
                    required
                    onChange={(e) => select(e.target.value)}
                  >
                    <option value="">Choose offer</option>
                    {offers.map((o) => (
                      <option value={o.id} key={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <Link href="/offers">Add an offer first →</Link>
              ))}
          </div>
        </details>
      </div>
      {paid && balance < costs.trend && (
        <span>
          Insufficient credits. Turn off web research in Options to compare
          captions for free.
        </span>
      )}
    </fieldset>
  );
}

type Card = {
  id: string;
  platform: Channel;
  intent: Draft["intent"];
  title: string;
  description: string;
  why: string;
  hooks: string[];
  note: string;
  links?: string[];
  date?: string;
  topic?: string;
};
export default function RadarIndex({
  ai,
  topical,
  workspace,
  account,
  winners,
  past,
  reader,
  pillars,
  offerNames,
  saved,
  items,
  storage,
  fresh,
}: {
  ai: boolean;
  workspace: string;
  topical: RadarExample[];
  account?: string;
  winners: string[];
  past: import("@/lib/radar-order").RadarHistory;
  reader: string;
  pillars: string[];
  offerNames: string[];
  saved: string[];
  items: (typeof pieces.$inferSelect)[];
  storage: string;
  fresh: string;
}) {
  const [waiting, wait] = useState("");

  const [error, report] = useState("");
  const marks = new Set(saved);
  const [hidden, hide] = useState<string[]>([]);
  const [query, search] = useState("");
  const [network, choose] = useState("");
  const [order, sortBy] = useState("default");
  const [source, setSource] = useState("");
  const [job, filter] = useState("");
  const [dismissed, view] = useState(false);
  const [hook, pick] = useState<Record<string, number>>({});
  const [localOnly, warn] = useState(false);
  function toggle(id: string) {
    const next = hidden.includes(id)
      ? hidden.filter((v) => v !== id)
      : [...hidden, id].slice(-500);
    hide(next);
    try {
      localStorage.setItem(storage, JSON.stringify(next));
    } catch (failure) {
      reportFailure("radar.write", failure);
      warn(true);
    }
  }
  const research: Card[] = items.map(({ id, data: d, createdAt }) => ({
    id,
    platform: d.platform,
    intent: d.intent,
    title: d.topic.slice(0, 110),
    topic: d.topic,
    description: d.caption,
    why: d.angle,
    hooks: d.links.length ? d.lines : d.variants,
    note: d.source,
    links: d.links,
    date: new Date(createdAt).toISOString().slice(0, 10),
  }));
  const all: Card[] = [...research, ...topical, ...formats];
  const [sequence, setSequence] = useState<string[]>([]);
  const [version, bump] = useState(0);
  const visited = useRef(false);
  const fallback = useRef<string[]>([]);
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  function rotate(excluded: string[], pool = all) {
    const key = storage + ":shown";
    let history = fallback.current;
    try {
      const prior: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      if (Array.isArray(prior))
        history = prior.filter((id) => typeof id === "string").slice(-150);
    } catch (failure) {
      reportFailure("radar.read", failure);
      warn(true);
    }
    const next = discoveryOrder(pool, history, marks, excluded, {
      winners,
      pillars,
      offerNames,
      history: past,
      reader,
    });
    const other = history.filter((id) => !pool.some((c) => c.id === id));
    fallback.current = [...other, ...next.history].slice(-150);
    const positions = new Map(next.order.map((id, index) => [id, index]));
    // Retain every item for search, dismissed cards, and later filter changes.
    setSequence(
      all
        .slice()
        .sort(
          (a, b) =>
            (positions.get(a.id) ?? Infinity) -
            (positions.get(b.id) ?? Infinity),
        )
        .map((c) => c.id),
    );
    try {
      localStorage.setItem(key, JSON.stringify(fallback.current));
    } catch (failure) {
      reportFailure("radar.write", failure);
      warn(true);
    }
  }
  const latest = useRef(rotate);
  useEffect(() => {
    latest.current = rotate;
  });
  useEffect(() => {
    function visit() {
      let excluded: string[] = [];
      try {
        const ids: unknown = JSON.parse(localStorage.getItem(storage) || "[]");
        if (Array.isArray(ids))
          excluded = ids.filter((x) => typeof x === "string");
      } catch (failure) {
        reportFailure("radar.read", failure);
        warn(true);
      }
      hide(excluded);
      latest.current(excluded);
    }
    if (!visited.current) {
      visited.current = true;
      visit();
    }
    function restored(e: PageTransitionEvent) {
      if (e.persisted) visit();
    }
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, [storage]);
  if (order === "default" && sequence.length) {
    const positions = new Map(sequence.map((id, index) => [id, index]));
    const position = (id: string) =>
      id === fresh && version === 0 ? -2 : (positions.get(id) ?? -1);
    all.sort((a, b) => position(a.id) - position(b.id));
  }
  const [related, expand] = useState(false);
  const groups = related ? relatedTerms(query) : [];
  const terms = groups.length
    ? groups
    : query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .map((t) => [t]);
  const cards = all.filter(
    (c) =>
      hidden.includes(c.id) === dismissed &&
      (!network || network === c.platform) &&
      (!job || job === c.intent) &&
      (!source ||
        source ===
          (c.date ? (c.links?.length ? "web" : "local") : "example")) &&
      terms.every((group) =>
        group.some((t) =>
          [c.title, c.topic, c.description, c.why, c.note, ...c.hooks]
            .join(" ")
            .toLowerCase()
            .includes(t),
        ),
      ),
  );
  if (order === "hook") {
    const scores = new Map(
      cards.map((card) => [card.id, bestOpeningScore(card.hooks)]),
    );
    cards.sort((a, b) => scores.get(b.id)! - scores.get(a.id)!);
  }
  if (order === "recent")
    cards.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const matches =
    order === "personal"
      ? preferences(all, marks, hidden, {
          winners,
          pillars,
          offerNames,
          history: past,
          reader,
        })
      : null;
  if (matches)
    cards.sort(
      (a, b) =>
        (matches.get(b.id)?.score ?? 0) - (matches.get(a.id)?.score ?? 0),
    );
  if (order === "proof")
    cards.sort((a, b) => (b.links?.length ?? 0) - (a.links?.length ?? 0));
  return (
    <>
      <div className="radar-refresh">
        <div>
          <strong>Discover ideas</strong>
          <span role="status">
            {refreshing
              ? "Refreshing…"
              : version
                ? "Showing another selection."
                : "A different selection on each visit."}{" "}
            Free refresh ·{" "}
            {ai
              ? "Use Research trends for a new web search."
              : "Examples and saved research."}
          </span>
        </div>
        <button
          className="secondary small"
          disabled={!!waiting || refreshing}
          onClick={() => {
            rotate(hidden, dismissed ? all : cards);
            bump((v) => v + 1);
            sortBy("default");
            view(false);
            startRefresh(() => router.refresh());
          }}
        >
          <RefreshCw size={16} aria-hidden />
          Refresh feed
        </button>
      </div>
      <details className="radar-browse">
        <summary>
          Search &amp; filter · {cards.length} {dismissed ? "dismissed" : ""}{" "}
          {cards.length === 1 ? "result" : "results"}
        </summary>
        <div className="radar-filter">
          <input
            type="search"
            aria-label="Search trend index"
            placeholder="Search examples and hooks"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={related}
              onChange={(e) => expand(e.target.checked)}
            />
            Related terms
          </label>
          <select
            aria-label="Filter platform"
            value={network}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">All platforms</option>
            {platform.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <select
            aria-label="Filter goal"
            value={job}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All goals</option>
            {intents.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <select
            aria-label="Sort examples"
            value={order}
            onChange={(e) => sortBy(e.target.value)}
          >
            <option value="default">Recommended order</option>
            <option value="personal">For you</option>
            <option value="recent">Latest research</option>
            <option value="hook">Best available opening</option>
            <option value="proof">Most source links</option>
          </select>
          <select
            aria-label="Filter source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="">All sources</option>
            <option value="web">Web research</option>
            <option value="local">Caption samples</option>
            <option value="example">Examples</option>
          </select>
          <span className="sr-only" aria-live="polite">
            {cards.length} {cards.length === 1 ? "result" : "results"}
          </span>
          <button className="secondary small" onClick={() => view(!dismissed)}>
            {dismissed
              ? "Back to index"
              : "Dismissed (" +
                all.filter((c) => hidden.includes(c.id)).length +
                ")"}
          </button>
        </div>
      </details>
      <div className="radar-key">
        Choose a hook to repurpose. The flame rates your selected line. Sorting
        compares each card’s best opening. Web research includes sources.
      </div>
      {localOnly && (
        <p>
          Browser storage unavailable. Suggestions and dismissals may repeat on
          reload.
        </p>
      )}
      {!cards.length && (
        <div className="panel">
          No matching {dismissed ? "dismissed " : ""}examples.{" "}
          <button
            className="secondary small"
            onClick={() => {
              search("");
              expand(false);
              filter("");
              sortBy("default");
              setSource("");
              choose("");
              view(false);
            }}
          >
            Show all
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {matches && (
        <p className="hint" role="status">
          {marks.size ||
          hidden.length ||
          winners.length ||
          pillars.length ||
          offerNames.length ||
          past.length ||
          reader
            ? "Ranked using your saves, dismissals, audience, topics and offers. Past engagement and recorded outcomes can lift a topic. Recent repeats move down."
            : "Save or dismiss examples to personalise this order."}
        </p>
      )}
      <div className="radar-grid">
        {cards.map((c) => {
          const Icon = icons[c.platform];
          const chosen = hook[c.id] ?? 0;
          const params = new URLSearchParams({
            [c.date ? "from" : "example"]: c.id,
            hook: String(chosen),
          });
          const score = openingReview(c.hooks[chosen]).score;
          const mark = c.id + ":" + chosen;
          return (
            <article className="panel radar-card" key={c.id}>
              <div className="radar-tags">
                <Icon size={16} />
                {c.platform}
                <span className="radar-format">
                  {c.date ? (c.links?.length ? "Web" : "Local") : "Format"}
                </span>
                <span className={"radar-goal " + c.intent}>{c.intent}</span>
                <span
                  className="radar-score"
                  title="Selected opening · writing checklist"
                  aria-label={"Hook score " + score + " out of 10"}
                >
                  <Flame size={15} />
                  {score}/10
                </span>
              </div>
              <h2>{c.title}</h2>
              {matches?.get(c.id)?.fit.map((v) => (
                <small key={v}>{v}</small>
              ))}
              {matches?.get(c.id)?.reason && (
                <small>
                  Similar to your saves · {matches.get(c.id)?.reason}
                </small>
              )}
              <p>{c.description}</p>
              <div className="radar-why">
                <strong>
                  {c.links?.length ? "Why now" : "Why it works"} ·{" "}
                </strong>
                {c.why}
              </div>
              <div
                className="radar-hooks"
                role="group"
                aria-label="Choose an opening hook"
              >
                {c.hooks.map((h, i) => (
                  <button
                    key={i}
                    aria-pressed={chosen === i}
                    onClick={() => pick({ ...hook, [c.id]: i })}
                  >
                    “{h}”
                  </button>
                ))}
              </div>
              <OpeningCheck
                options={c.hooks}
                chosen={chosen}
                pick={(n) => pick({ ...hook, [c.id]: n })}
              />
              <div className="radar-actions">
                <span className="radar-state">
                  {fresh === c.id && version === 0
                    ? "New"
                    : c.date
                      ? c.links?.length
                        ? "Sourced"
                        : "Sample analysis"
                      : "Example"}
                </span>
                {marks.has(mark) ? (
                  <Link
                    className="radar-save blue"
                    href="/ideas"
                    aria-label="Open saved ideas"
                    title="Saved · Open Idea Bank"
                  >
                    <Bookmark size={18} fill="currentColor" />
                    Saved
                  </Link>
                ) : (
                  <button
                    className="radar-save secondary"
                    disabled={!!waiting}
                    aria-label="Save to Idea Bank"
                    title="Save this hook to Idea Bank"
                    onClick={async () => {
                      if (waiting) return;
                      report("");
                      wait(mark);
                      try {
                        if (
                          !(await saveRadar(workspace, account, c.id, chosen))
                        )
                          report("Your account changed. Reload before saving.");
                      } catch (failure) {
                        reportFailure("radar.research", failure);
                        report(
                          "Could not confirm this save. Check Idea Bank or try again.",
                        );
                      } finally {
                        wait("");
                      }
                    }}
                  >
                    <Bookmark size={18} />
                    {waiting === mark ? "Saving…" : "Save"}
                  </button>
                )}
                <button className="radar-dismiss" onClick={() => toggle(c.id)}>
                  {dismissed ? "Restore" : "Dismiss"}
                </button>
                <Link
                  prefetch={false}
                  className="button secondary"
                  href={"/carousels?" + params}
                >
                  <LayoutGrid size={16} />
                  Carousel
                </Link>
                <Link
                  prefetch={false}
                  className="button"
                  href={"/ideas?" + params}
                >
                  <Sparkles size={16} />
                  Create ideas
                </Link>
              </div>
              <div className="radar-note">
                {c.date && (
                  <Link className="blue" href={"/content/" + c.id}>
                    {c.date} · Review & history ↗{" "}
                  </Link>
                )}
                {c.date && <>Added {c.date} · </>}
                {c.note}
                {c.links?.map((link) => (
                  <a
                    className="blue"
                    key={link}
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {" "}
                    {new URL(link).hostname} ↗
                  </a>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
