"use client";
import Directions from "../directions";
import { reportFailure } from "@/lib/failures";
import { takeRecording } from "@/app/recording";
import { strategy } from "@/lib/strategy";
import {
  campaignCards,
  journeyCards,
  campaignDates,
  formatEvidence,
  transcriptHighlights,
} from "@/lib/director";
import Director from "./director";
import Kit, { type ReadKit } from "./kit";
import CustomerPicker from "@/app/customer-picker";
import type { Choice } from "@/lib/customers";
import { targetId } from "@/lib/customers";
import { useEffect, useRef, useState } from "react";
import { download } from "@/lib/render";

import Link from "next/link";
import { platform, paths, intents } from "@/lib/ai/model";
import { costs } from "@/lib/credits";
import {
  planWeek,
  reviewCalendar,
  voiceGuide,
  emptyWeek,
  planSchema,
  type Card,
  type Week,
  type Post,
  type Receipt,
} from "@/lib/week";
import { rate } from "@/lib/calendar";
import { Temporal } from "@js-temporal/polyfill";
import Outcomes from "./outcomes";
import Cloud, { type CloudProps } from "./cloud";
import VoiceNote from "../voice-note";
import Capture from "./capture";

type Props = {
  idea?: {
    watchUrl?: string;
    title: string;
    notes: string;
    platform: Card["platform"];
  };
  seed?: string;
  cloud: CloudProps;
  occupied: string[];
  now: Date;
  readKit: ReadKit;
  storage: string;
  generate: (
    input: unknown,
  ) => Promise<{ result: string } | { error: string; pending?: boolean }>;
  insights?: () => Promise<{ topic: string; n: number }[]>;
  simulate?: (body: string, channel: string) => Promise<string>;
  posts: Post[];
  receipts?: Receipt[];
  customers: Choice[];
  offers: {
    id: string;
    name: string;
    keyword: string;
    avatarId: string | null;
  }[];
  sources: { name: string; kind: string; copy: string }[];
  ai: boolean;
  rules?: { enabled: boolean; automatic: boolean; cap: number };
};

export default function WeekBoard({
  cloud,
  idea,
  seed,
  occupied,
  now,
  readKit,
  storage,
  generate,
  insights,
  simulate,
  posts,
  receipts,
  offers,
  customers,
  sources,
  ai,
  rules,
}: Props) {
  const [incoming, receive] = useState("");
  const transferred = useRef(false);
  const angle = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (
      transferred.current ||
      new URLSearchParams(location.search).get("recording") !== "1"
    )
      return;
    transferred.current = true;
    const text = takeRecording(storage);
    if (text) receive(text);
    else
      say(
        "This recording transfer expired. Return to the reel and send the captions again in this tab.",
      );
  }, [storage]);
  const key = "week-v1" + storage;
  const [week, setWeek] = useState<Week>(emptyWeek),
    [source, setSource] = useState("");
  const [start, setStart] = useState(""),
    [target, setTarget] = useState<Card["platform"]>("Instagram");
  const [notice, say] = useState(""),
    [busy, setBusy] = useState(false);
  const [topics, setTopics] = useState<{ topic: string; n: number }[]>();
  const [preview, setPreview] = useState("");
  const [remember, setRemember] = useState(false),
    [storageError, warn] = useState("");
  const [generation, reset] = useState(0);
  const previous = useRef<string | null>(null);
  const locked = useRef(false);
  const stopAfterCurrent = useRef(false);
  const [batch, setBatch] = useState(false);
  useEffect(() => {
    setStart(Temporal.Now.plainDateISO().toString());
    try {
      const stored = localStorage.getItem(key);
      previous.current = stored;
      if (stored) {
        const loaded = planSchema.parse(JSON.parse(stored));
        setWeek(loaded);
        if (loaded.cards.length) {
          setStart(loaded.cards[0].date);
          setTarget(loaded.cards[0].platform);
        }
        setRemember(true);
      }
    } catch (failure) {
      reportFailure("plan.read", failure);
      warn(
        "Browser storage unavailable or saved data invalid. Keep a separate copy.",
      );
    }
  }, [key]);
  function save(value: Week, enabled = remember) {
    setWeek(value);
    if (!enabled) return;
    try {
      if (localStorage.getItem(key) !== previous.current) {
        warn(
          "This plan changed in another tab. Saving paused. Copy your work before reloading.",
        );
        return;
      }
      const text = JSON.stringify(planSchema.parse(value));
      localStorage.setItem(key, text);
      previous.current = text;
      setRemember(true);
      warn("");
    } catch (failure) {
      reportFailure("plan.write", failure);
      warn("Unable to save the plan on this browser.");
    }
  }
  function erase() {
    if (
      !confirm(
        "Clear this plan and voice preferences from this browser? Saved studio drafts remain.",
      )
    )
      return;
    try {
      if (localStorage.getItem(key) !== previous.current) {
        warn("This plan changed in another tab. Reload before clearing it.");
        return;
      }
      localStorage.removeItem(key);
      previous.current = null;
      warn("");
    } catch (failure) {
      reportFailure("plan.clear", failure);
      warn("Couldn’t remove the browser copy.");
      return;
    }
    setRemember(false);
    reset((n) => n + 1);
    setWeek(emptyWeek);
    setSource("");
    say("");
  }
  const ranked = posts
    .filter((p) => p.reach > 0)
    .sort((a, b) => rate(b) - rate(a));
  const selected = posts.find((p) => p.id === seed);
  const strongest = strategy(posts, now)?.winner;
  const missing = week.cards.filter((c) => !c.result);
  const offer = offers.find((o) => o.id === week.offer);
  function change(i: number, patch: Partial<Card>) {
    save({
      ...week,
      cards: week.cards.map((c, n) => (n === i ? { ...c, ...patch } : c)),
    });
  }
  async function draft(indices: number[], paid: boolean, initial = week) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    stopAfterCurrent.current = false;
    setBatch(indices.length > 1);
    let next = initial;
    try {
      for (const i of indices) {
        const card = next.cards[i];
        if (card.result) continue;
        if (stopAfterCurrent.current) {
          say(
            "Paused. Your finished drafts are saved. Create remaining templates to resume.",
          );
          return;
        }
        if (card.intent === "Sell" && !offer) {
          say("Select a current offer for the sales draft.");
          return;
        }
        if (card.brief.trim().length < 2) {
          say("Add a brief for " + card.date);
          return;
        }
        const request = card.key || crypto.randomUUID();
        const update = (patch: Partial<Card>) => {
          next = {
            ...next,
            cards: next.cards.map((c, n) => (n === i ? { ...c, ...patch } : c)),
          };
          save(next);
        };
        const avatarId = targetId(
          card.avatarId,
          next.avatarId,
          card.intent === "Sell" ? offer?.avatarId : undefined,
        );
        update({ key: request, paid, avatarId });
        say(
          "Preparing " +
            card.date +
            " · " +
            (i + 1) +
            " of " +
            next.cards.length +
            "…",
        );
        const answer = await generate({
          key: request,
          weekIndex: i % 7,
          campaignAngle: card.angle,
          kind: card.kind,
          platform: card.platform,
          mode: card.mode,
          intent: card.intent,
          topic: [
            card.brief.trim(),
            paid && week.voice.trim()
              ? "Style preferences: " + week.voice.trim()
              : "",
          ]
            .filter(Boolean)
            .join("\n"),
          count: 8,
          avatarId,
          offerId: card.intent === "Sell" ? week.offer : undefined,
          ai: paid,
        });
        if ("error" in answer) {
          if (!answer.pending) update({ key: undefined, paid: undefined });
          say(card.date + " · " + answer.error);
          return;
        }
        update({ result: answer.result, key: undefined, paid: undefined });
      }
      say("Drafts saved to the workspace. Review each one before scheduling.");
    } catch (failure) {
      reportFailure("plan.draft", failure);
      say(
        "Connection interrupted. Retry the same request to check for a saved draft.",
      );
    } finally {
      setBatch(false);
      locked.current = false;
      setBusy(false);
    }
  }
  const [deck, setDeck] = useState<{
    source: string;
    avatarId?: string | null;
    platform: string;
    key: string;
    result?: string;
    message?: string;
  }>();
  const currentDeck =
    deck?.source === source &&
    deck.platform === target &&
    deck.avatarId === targetId(week.avatarId, undefined, offer?.avatarId)
      ? deck
      : undefined;
  async function fromNotes() {
    if (locked.current) return;
    const request = {
      source,
      platform: target,
      avatarId: targetId(week.avatarId, undefined, offer?.avatarId),
      key: currentDeck?.key ?? crypto.randomUUID(),
    };
    locked.current = true;
    setBusy(true);
    setDeck({ ...request, message: "Building carousel…" });
    try {
      const answer = await generate({
        key: request.key,
        kind: "carousel",
        platform: target,
        mode: "Teach",
        intent: "Grow",
        topic: source.trim(),
        count: Math.max(
          6,
          Math.min(10, 3 + Math.ceil(source.trim().length / 210)),
        ),
        spoken: true,
        avatarId: request.avatarId,
        ai: false,
      });
      setDeck(
        "result" in answer
          ? { ...request, result: answer.result }
          : {
              ...request,
              key: answer.pending ? request.key : crypto.randomUUID(),
              message: answer.error,
            },
      );
    } catch (failure) {
      reportFailure("plan.notes", failure);
      setDeck({
        ...request,
        message: "Couldn’t confirm the draft. Retry to check the same request.",
      });
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const pending = week.cards.some((c) => c.key);
  return (
    <div className="fields mt-5">
      <p>
        Turn a recording transcript, idea or past post into a week or a 30-day
        campaign. Drafts go to your shared studio. Nothing publishes here.
      </p>
      <div className="actions-inline">
        <a className="button secondary small" href="#campaign-topic">
          Choose a topic
        </a>
        <a className="button secondary small" href="#director">
          30-day planner
        </a>
        {week.cards.length > 0 && (
          <a className="button secondary small" href="#campaign-results">
            Review briefs
          </a>
        )}
      </div>
      {idea && (
        <section className="panel fields">
          <div className="eyebrow">
            {idea.watchUrl ? "Competitor watchlist" : "From Idea Bank"} ·{" "}
            {idea.platform}
          </div>
          <h2>{idea.title}</h2>
          {idea.watchUrl && (
            <>
              <a href={idea.watchUrl} rel="noreferrer" target="_blank">
                View original post ↗
              </a>
              <label>
                Your angle
                <input
                  key={idea.watchUrl}
                  ref={angle}
                  required
                  minLength={2}
                  maxLength={150}
                  placeholder="What did you try, and what happened?"
                />
              </label>
            </>
          )}
          <button
            disabled={busy || !start}
            onClick={() => {
              const topic = (
                idea.watchUrl ? (angle.current?.value ?? "") : idea.title
              )
                .trim()
                .slice(0, 150);
              if (topic.length < 2) {
                angle.current?.focus();
                say(
                  idea.watchUrl
                    ? "Add your own angle to start a plan."
                    : "Choose a longer opening in Idea Bank.",
                );
                return;
              }
              if (
                (week.cards.length || week.topic || source) &&
                !confirm(
                  "Replace this working plan with seven new briefs? Saved drafts stay in My content.",
                )
              )
                return;
              setSource(idea.notes);
              setTarget(idea.platform);
              save({
                ...emptyWeek,
                topic,
                cards: planWeek(start, topic, idea.notes, idea.platform, false),
              });
              reset((n) => n + 1);
              say(
                "Seven briefs ready. Check the copy and choose how to create drafts.",
              );
            }}
          >
            Plan seven posts · Free
          </button>
        </section>
      )}
      {incoming && (
        <section className="panel fields" id="recording">
          <div className="eyebrow blue">From Reel Studio</div>
          <h2>One recording, seven drafts</h2>
          <Directions
            key={target}
            source={incoming}
            platform={target}
            avatarId={week.avatarId}
            ai={ai}
            generate={generate}
          />
          <p>
            {incoming.slice(0, 220)}
            {incoming.length > 220 ? "…" : ""}
          </p>
          <p className="hint">
            Create four reels and three carousels in your shared studio,
            starting today. Uses the selected platform and customer. Nothing is
            scheduled. {remember ? "Browser saving is on." : ""}
          </p>
          <div className="actions-inline">
            <button
              disabled={busy || pending}
              onClick={() => {
                if (
                  (week.cards.length || week.topic || source) &&
                  !confirm(
                    "Replace your working plan with seven recording drafts? Existing studio drafts stay saved.",
                  )
                )
                  return;
                const topic = incoming.slice(0, 150);
                const date = Temporal.Now.plainDateISO().toString();
                const next = {
                  ...week,
                  topic,
                  offer: "",
                  cards: planWeek(date, topic, incoming, target, false),
                };
                setSource(incoming);
                receive("");
                save(next);
                setStart(date);
                void draft(
                  next.cards.map((_, i) => i),
                  false,
                  next,
                );
              }}
            >
              Create seven drafts · Free
            </button>
            <button
              className="secondary"
              disabled={busy || pending}
              onClick={() => {
                if (
                  (week.cards.length || week.topic || source) &&
                  !confirm(
                    "Replace this working plan? Saved drafts stay in My content.",
                  )
                )
                  return;
                const date = Temporal.Now.plainDateISO().toString();
                const dates = campaignDates(date, 7, occupied);
                if (!dates.length) {
                  say(
                    "The next 30 days are fully booked. Choose another start date in the planner.",
                  );
                  return;
                }
                const topic = (
                  transcriptHighlights(incoming, 1)[0] ?? incoming
                ).slice(0, 150);
                const cards = campaignCards(
                  dates,
                  topic,
                  incoming,
                  target,
                  false,
                  formatEvidence(posts, target, "Engagement", now).preferred,
                );
                setSource(incoming);
                receive("");
                setStart(date);
                save({ ...week, topic, offer: "", cards });
                say(
                  cards.length +
                    " recording briefs ready. Scheduled dates skipped. Review before creating drafts.",
                );
                requestAnimationFrame(() =>
                  document
                    .getElementById("campaign-results")
                    ?.scrollIntoView({ block: "start" }),
                );
              }}
            >
              Plan 30 days from this recording
            </button>
            <button
              className="secondary"
              disabled={busy || pending}
              onClick={() => {
                if (source && !confirm("Replace the current transcript?"))
                  return;
                setSource(incoming);
                if (!week.topic)
                  save({ ...week, topic: incoming.slice(0, 150) });
                receive("");
                location.hash = "campaign-topic";
              }}
            >
              Edit transcript first
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => receive("")}
            >
              Dismiss
            </button>
          </div>
        </section>
      )}
      <Cloud
        key={generation}
        {...cloud}
        week={week}
        busy={busy || pending}
        load={(w) => {
          setSource("");
          save(w);
          say("");
          if (w.cards.length) {
            setStart(w.cards[0].date);
            setTarget(w.cards[0].platform);
          }
        }}
      />
      <fieldset disabled={busy} className="fields min-w-0">
        {!week.cards.length && (
          <section id="start" className="panel fields">
            <div className="eyebrow blue">Quick start</div>
            <h2>Your first week in three questions</h2>
            <form
              className="fields"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const [what, who, goal] = ["what", "who", "goal"].map((k) =>
                  String(f.get(k)).trim(),
                );
                if (!what || !who || !goal) {
                  say("Complete all three answers.");
                  return;
                }
                const topic = what + " for " + who;
                const cards = planWeek(
                  Temporal.Now.plainDateISO().toString(),
                  topic,
                  "Help " + who + " " + goal,
                  target,
                  false,
                );
                save({ ...week, offer: "", topic, cards });
                say(
                  "Review your seven briefs below. Create free drafts when ready.",
                );
              }}
            >
              <label>
                What do you offer?
                <input name="what" required maxLength={70} />
              </label>
              <label>
                Who do you help?
                <input name="who" required maxLength={70} />
              </label>
              <label>
                What should they achieve?
                <input name="goal" required maxLength={120} />
              </label>
              <button className="secondary">Plan my first week</button>
            </form>
          </section>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          <section className="panel fields min-w-0">
            <h2 id="campaign-topic" style={{ scrollMarginTop: 100 }}>
              What should we cover?
            </h2>
            {selected && (
              <div className="inset fields">
                <div className="eyebrow">
                  From Analytics · {selected.platform}
                </div>
                <strong>{selected.title}</strong>
                <button
                  disabled={pending}
                  onClick={() => {
                    if (
                      week.topic &&
                      !confirm(
                        "Replace the topic? Your existing briefs stay in place until you rebuild.",
                      )
                    )
                      return;
                    save({
                      ...week,
                      topic: selected.title.replace(/\s+/g, " ").slice(0, 150),
                    });
                    const channel = platform.find(
                      (p) => p === selected.platform,
                    );
                    if (channel) setTarget(channel);
                    document
                      .getElementById("director")
                      ?.scrollIntoView({ block: "center" });
                  }}
                >
                  Use this post for a campaign
                </button>
              </div>
            )}
            {selected ? null : strongest ? (
              <div className="inset">
                <div className="eyebrow">
                  Suggested follow-up · recent posts
                </div>
                <p>
                  {strongest.title} · {rate(strongest).toFixed(1)}% interactions
                  per reach across {strongest.reach} reached. Try a follow-up
                  with a different example.
                </p>
                <button
                  className="secondary"
                  onClick={() =>
                    save({ ...week, topic: strongest.title.slice(0, 150) })
                  }
                >
                  Use as topic
                </button>
              </div>
            ) : (
              <Link className="blue" href="/performance">
                Open Analytics for a personalized suggestion →
              </Link>
            )}
            <label>
              Weekly topic
              <input
                value={week.topic}
                maxLength={150}
                onChange={(e) => save({ ...week, topic: e.target.value })}
                placeholder="How to plan a first workshop"
              />
            </label>
            {sources.length > 0 && (
              <label>
                Start from a workspace idea or trend
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      const s = sources[Number(e.target.value)];
                      setSource(s.copy);
                      save({ ...week, topic: s.name.slice(0, 150) });
                    }
                  }}
                >
                  <option value="">Choose a source</option>
                  {sources.map((s, i) => (
                    <option key={i} value={i}>
                      {s.kind} · {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Transcript or notes (optional)
              <textarea
                rows={4}
                value={source}
                maxLength={50000}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Paste a recording transcript to distribute excerpts across the week."
              />
            </label>
            <div className="actions-inline">
              <VoiceNote weekly value={source} apply={setSource} />
              {source.trim().length < 2 ? (
                <Link href="/carousels#voice" className="blue">
                  Speak a carousel instead →
                </Link>
              ) : source.trim().length > 1800 ? (
                <span className="hint">
                  For a single carousel, shorten these notes to 1,800
                  characters.
                </span>
              ) : currentDeck?.result ? (
                <Link
                  className="blue"
                  href={"/carousels/" + currentDeck.result}
                >
                  Open carousel →
                </Link>
              ) : (
                <button type="button" onClick={fromNotes}>
                  Build carousel from notes · Free
                </button>
              )}
              {currentDeck?.message && (
                <span role="status">{currentDeck.message}</span>
              )}
            </div>
            <Capture onText={setSource} />
            <label>
              Voice preferences for Claude
              <textarea
                maxLength={450}
                value={week.voice}
                onChange={(e) => save({ ...week, voice: e.target.value })}
                placeholder="Short sentences. Use practical examples from workshops."
              />
            </label>
            {strongest && (
              <details>
                <summary>Learn from strong openings</summary>
                <p className="hint">
                  Suggested from up to three posts ranked by interactions per
                  reach. Edit the examples before requesting a Claude draft.
                </p>
                <p className="whitespace-pre-wrap">{voiceGuide(ranked)}</p>
                <button
                  className="secondary"
                  onClick={() => {
                    if (
                      !week.voice ||
                      confirm(
                        "Replace your voice preferences with these examples?",
                      )
                    )
                      save({ ...week, voice: voiceGuide(ranked) });
                  }}
                >
                  Use this voice guide
                </button>
              </details>
            )}
            <div className="pair">
              <label>
                Start date
                <input
                  type="date"
                  value={start}
                  min="2000-01-01"
                  max="2099-12-25"
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <label>
                Primary platform
                <select
                  value={target}
                  onChange={(e) =>
                    setTarget(e.target.value as Card["platform"])
                  }
                >
                  {platform.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Offer for sales posts
              <select
                value={week.offer}
                disabled={pending}
                onChange={(e) => save({ ...week, offer: e.target.value })}
              >
                <option value="">No sales post</option>
                {offers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
            <CustomerPicker
              label="Customer for the campaign"
              people={customers}
              value={week.avatarId}
              disabled={pending}
              defaultId={offer?.avatarId}
              onChange={(avatarId) => save({ ...week, avatarId })}
            />
            <button
              disabled={
                pending ||
                week.topic.trim().length < 2 ||
                !start ||
                start < "2000-01-01" ||
                start > "2099-12-25"
              }
              onClick={() => {
                if (
                  week.cards.length &&
                  !confirm(
                    "Replace the current plan with seven briefs? Existing studio drafts will remain.",
                  )
                )
                  return;
                save({
                  ...week,
                  cards: planWeek(start, week.topic, source, target, !!offer),
                });
                say("Seven briefs ready below.");
              }}
            >
              {week.cards.length ? "Rebuild seven briefs" : "Create my week"} ·
              Free
            </button>
            <div className="fields">
              <strong>Build toward an offer</strong>
              <small>
                Start with a story, teach a step, test a myth, show proof, go
                behind the scenes, answer an objection and invite a response.
                Uses your recent format results when available. Skips booked
                dates.
              </small>
              <button
                className="secondary"
                type="button"
                disabled={
                  busy ||
                  pending ||
                  week.topic.trim().length < 2 ||
                  !start ||
                  start < "2000-01-01" ||
                  start > "2099-12-02"
                }
                onClick={() => {
                  const dates = campaignDates(start, 7, occupied).slice(0, 7);
                  if (dates.length !== 7) {
                    say(
                      "Choose a start date with seven open days in the next month.",
                    );
                    return;
                  }
                  if (
                    week.cards.length &&
                    !confirm(
                      "Replace your plan with a seven-post sequence? Existing drafts will remain.",
                    )
                  )
                    return;
                  const cards = journeyCards(
                    dates,
                    week.topic,
                    source,
                    target,
                    offer?.name,
                    posts,
                    now,
                  );
                  save({ ...week, cards });
                  say(
                    "Seven connected briefs ready. Check the examples and evidence before drafting.",
                  );
                  requestAnimationFrame(() =>
                    document
                      .getElementById("campaign-results")
                      ?.scrollIntoView({ block: "center" }),
                  );
                }}
              >
                Plan seven connected posts · Free
              </button>
            </div>
            <Director
              posts={posts}
              now={now}
              occupied={occupied}
              topic={week.topic}
              source={source}
              target={target}
              start={start}
              sell={!!offer}
              disabled={pending}
              apply={(cards) => {
                if (
                  week.cards.length &&
                  !confirm(
                    "Replace these briefs? Existing studio drafts will remain.",
                  )
                )
                  return;
                save({ ...week, cards });
                say(cards.length + " briefs ready for review.");
                requestAnimationFrame(() =>
                  document
                    .getElementById("campaign-results")
                    ?.scrollIntoView({ block: "center" }),
                );
              }}
            />
            <p className="hint">
              Save briefs and voice preferences for this account on this
              browser. Source files and audio are excluded. Excerpts and Claude
              preferences used in drafts become part of shared studio content.
              Avoid shared devices.
            </p>
            <div className="actions-inline">
              {remember ? (
                <span>Saving in this browser</span>
              ) : (
                <button className="secondary" onClick={() => save(week, true)}>
                  Remember this plan
                </button>
              )}
              <button className="secondary" onClick={erase}>
                Clear plan
              </button>
            </div>
            {storageError && <p role="alert">{storageError}</p>}
          </section>
          <div className="fields min-w-0 self-start">
            {insights && (
              <section className="panel fields">
                <h2>What people ask about</h2>
                <p>
                  Count English keywords in up to 1,000 live DMs and comments
                  from the last 30 days. Only topic totals return to this page.
                  No message text goes to Claude.
                </p>
                <button
                  className="secondary"
                  onClick={async () => {
                    setBusy(true);
                    try {
                      setTopics(await insights());
                    } catch (failure) {
                      reportFailure("plan.insights", failure);
                      say(
                        "Couldn’t check this inbox. Refresh and confirm the account.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Analyze this inbox
                </button>
                {topics?.length === 0 && <p>No matching topics yet.</p>}
                {topics?.map((t) => (
                  <button
                    className="secondary"
                    key={t.topic}
                    onClick={() => save({ ...week, topic: t.topic })}
                  >
                    {t.topic} · {t.n} → Use as topic
                  </button>
                ))}
              </section>
            )}
            {simulate && rules && (
              <section className="panel fields">
                <h2>Test the path to an offer</h2>
                <p>
                  {rules.enabled
                    ? rules.automatic
                      ? "Automatic rules"
                      : "Assisted rules"
                    : "Rules off"}{" "}
                  · {rules.cap} reply limit. Simulate a new conversation at the
                  current time. No message is sent.
                </p>
                {offer && (
                  <strong>
                    {offer.name} · {offer.keyword}
                  </strong>
                )}
                <form
                  className="fields"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    setBusy(true);
                    try {
                      setPreview(
                        await simulate(
                          String(f.get("sample")),
                          String(f.get("channel")),
                        ),
                      );
                    } catch (failure) {
                      reportFailure("plan.simulate", failure);
                      setPreview("Test unavailable. Check the account.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <select name="channel" aria-label="Sample channel">
                    <option>Comment</option>
                    <option>DM</option>
                  </select>
                  <input
                    name="sample"
                    aria-label="Sample message"
                    placeholder="Type a sample offer keyword"
                    maxLength={500}
                    required
                  />
                  <button className="secondary">Preview reply decision</button>
                </form>
                {preview && <p role="status">{preview}</p>}
                <div className="actions-inline">
                  <Link className="blue" href="/automations">
                    Reply rules
                  </Link>
                  <Link className="blue" href="/audience/campaigns">
                    Email campaigns
                  </Link>
                </div>
              </section>
            )}
            <Outcomes posts={posts} storage={storage} receipts={receipts} />
          </div>
        </div>
        {week.cards.length > 0 && (
          <>
            <div className="row">
              <h2 id="campaign-results" style={{ scrollMarginTop: 100 }}>
                {week.cards.length - missing.length} of {week.cards.length}{" "}
                drafted
              </h2>
              <div className="actions-inline">
                {missing.length > 0 && (
                  <button
                    disabled={pending}
                    onClick={() =>
                      draft(
                        week.cards.map((_, i) => i),
                        false,
                      )
                    }
                  >
                    Create remaining templates · Free
                  </button>
                )}
                <button
                  className="secondary"
                  onClick={() =>
                    download(
                      new Blob(
                        [
                          reviewCalendar(
                            week.cards,
                            new Date(),
                            crypto.randomUUID(),
                          ),
                        ],
                        { type: "text/calendar;charset=utf-8" },
                      ),
                      "studio-reviews.ics",
                    )
                  }
                >
                  Download review calendar
                </button>
                <Link className="button secondary" href="/planner">
                  Planner →
                </Link>
              </div>
            </div>
            <Kit
              key={week.cards.map((c) => c.result || "").join(",")}
              cards={week.cards}
              read={readKit}
            />
            <p className="hint">
              Dates are targets. Approve and schedule in Planner.{" "}
              {ai &&
                "Claude receives the brief, voice preferences, selected customer, workspace brand context and applicable offer details. Each AI draft costs 5 credits. Templates use the workspace profile."}
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              {week.cards.map((card, i) => (
                <section key={i} className="panel fields min-w-0">
                  <div className="row">
                    <h3>{card.date}</h3>
                    <span className="eyebrow">
                      {card.mode} · {card.kind}
                    </span>
                  </div>
                  <div className="pair">
                    <label>
                      Goal
                      <select
                        disabled={!!card.result || !!card.key}
                        value={card.intent}
                        onChange={(e) =>
                          change(i, {
                            intent: e.target.value as Card["intent"],
                          })
                        }
                      >
                        {intents.map((p) => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Platform
                      <select
                        disabled={!!card.result || !!card.key}
                        value={card.platform}
                        onChange={(e) =>
                          change(i, {
                            platform: e.target.value as Card["platform"],
                          })
                        }
                      >
                        {platform.map((p) => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="pair">
                    <label>
                      Target date
                      <input
                        type="date"
                        min="2000-01-01"
                        max="2099-12-31"
                        value={card.date}
                        onChange={(e) => {
                          if (e.target.validity.valid && e.target.value)
                            change(i, { date: e.target.value });
                        }}
                      />
                    </label>
                    <label>
                      Format
                      <select
                        disabled={!!card.result || !!card.key}
                        value={card.kind}
                        onChange={(e) =>
                          change(i, { kind: e.target.value as Card["kind"] })
                        }
                      >
                        <option value="reel">Reel</option>
                        <option value="carousel">Carousel</option>
                      </select>
                    </label>
                  </div>
                  {(occupied.includes(card.date) ||
                    week.cards.some(
                      (other, n) => n !== i && other.date === card.date,
                    )) && (
                    <p className="hint">
                      Another post targets this date. Review the calendar before
                      scheduling.
                    </p>
                  )}
                  <CustomerPicker
                    people={customers}
                    value={card.avatarId}
                    defaultId={targetId(
                      week.avatarId,
                      undefined,
                      offer?.avatarId,
                    )}
                    disabled={!!card.result || !!card.key}
                    onChange={(avatarId) => change(i, { avatarId })}
                  />
                  <textarea
                    rows={4}
                    aria-label={"Brief for " + card.date}
                    value={card.brief}
                    maxLength={900}
                    readOnly={!!card.result || !!card.key}
                    onChange={(e) => change(i, { brief: e.target.value })}
                  />
                  {card.kind === "reel" && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={card.filmed}
                        onChange={(e) =>
                          change(i, { filmed: e.target.checked })
                        }
                      />
                      Footage recorded
                    </label>
                  )}
                  <div className="actions-inline">
                    {card.result ? (
                      <>
                        <Link
                          className="button"
                          href={paths[card.kind] + "/" + card.result}
                        >
                          Review draft →
                        </Link>
                        <Link
                          className="blue"
                          href={
                            "/planner?piece=" +
                            card.result +
                            "&date=" +
                            card.date
                          }
                        >
                          Plan this draft →
                        </Link>
                        {card.kind === "reel" && (
                          <Link
                            className="blue"
                            href={"/teleprompter/" + card.result}
                          >
                            Rehearse
                          </Link>
                        )}
                      </>
                    ) : card.key ? (
                      <button onClick={() => draft([i], !!card.paid)}>
                        Retry{" "}
                        {card.paid ? "Claude · up to 5 credits" : "template"}
                      </button>
                    ) : (
                      <>
                        <button
                          className="secondary"
                          onClick={() => draft([i], false)}
                        >
                          Create template
                        </button>
                        {ai && (
                          <button onClick={() => draft([i], true)}>
                            Claude · {costs[card.kind]} credits
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </fieldset>
      {notice && (
        <div className="panel row sticky bottom-24">
          <span role="status">{notice}</span>
          {batch && (
            <button
              className="secondary small"
              onClick={() => {
                stopAfterCurrent.current = true;
                say("Finishing the current draft…");
              }}
            >
              Pause after this draft
            </button>
          )}
          {!busy && (
            <button className="secondary small" onClick={() => say("")}>
              Dismiss
            </button>
          )}
        </div>
      )}
    </div>
  );
}
