"use client";
import { takeGuide } from "@/lib/guide-transfer";
import { openingIssue, takeOpening } from "@/lib/creative-transfer";
import { reportFailure } from "@/lib/failures";
import CustomerPicker from "@/app/customer-picker";
import type { Choice } from "@/lib/customers";
import StudioEmpty from "../studio-empty";
import type { Design } from "@/lib/design";
import css from "./builder.module.css";
import VoiceNote from "./voice-note";
import RadarIndex, { Research } from "./trends/radar";
import { IntentChip } from "@/app/intent-chip";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LayoutGrid, Video, Sparkles, Check } from "lucide-react";
import type { pieces } from "@/lib/db/schema";
import {
  intents,
  paths,
  platform,
  type Draft,
  type Kind,
} from "@/lib/ai/model";
import { costs } from "@/lib/credits";
import { checkDraftRequest, createDraft } from "./create";
type Item = typeof pieces.$inferSelect;
const names = {
  trend: "Research topic",
  idea: "Create idea",
  carousel: "Build carousel",
  reel: "Write reel script",
};
// Bring the transferred brief into view below the video editor without opening a mobile keyboard.
function revealBrief(node: HTMLElement | null) {
  if (!node) return;
  node.focus({ preventScroll: true });
  node.scrollIntoView({ block: "center" });
}

export default function Shelf({
  design,
  winners,
  history,
  topical,
  saved,
  account,
  brief,
  userId,
  openingKey,
  post,
  winner,
  id,
  kind,
  items,
  offers,
  customers,
  seed,
  sourceId,
  reader,
  pillars,
  balance,
  ai,
}: {
  design?: Design;
  winners: string[];
  history: import("@/lib/radar-order").RadarHistory;
  topical: import("@/lib/radar-topics").RadarExample[];
  saved: string[];
  account?: string;
  userId: string;
  openingKey?: string;
  post?: string;
  brief?: {
    formatId?: string;
    topic: string;
    platform: Draft["platform"];
    intent: Draft["intent"];
    description: string;
  };
  winner?: string;
  id: string;
  kind: Kind;
  role: string;
  items: Item[];
  offers: { name: string; id: string; avatarId: string | null }[];
  customers: Choice[];
  seed?: Draft;
  sourceId?: string;
  reader: string;
  pillars: string[];
  balance: number;
  ai: boolean;
}) {
  const [slides, resize] = useState(7);
  const [topic, write] = useState(
      brief?.topic || winner || seed?.lines[0] || "",
    ),
    [spoken, setSpoken] = useState(false),
    [intent, aim] = useState<Draft["intent"]>(
      brief?.intent || seed?.intent || "Grow",
    ),
    [filter, show] = useState("All"),
    [avatarId, target] = useState(seed?.avatarId),
    [offer, select] = useState(seed?.offerId ?? ""),
    [busy, setBusy] = useState(false),
    [error, say] = useState(""),
    [paid, setPaid] = useState(
      kind === "trend" && ai && balance >= costs.trend,
    ),
    [channel, setChannel] = useState<Draft["platform"]>(
      brief?.platform || seed?.platform || "Instagram",
    ),
    [mode, setMode] = useState<Draft["mode"]>(seed?.mode ?? "Teach"),
    [fresh, mark] = useState("");
  const router = useRouter(),
    short = kind === "trend" || kind === "idea";
  // Keep only the opaque job ID in the tab. A status check never generates
  // content, calls a provider or creates a second reservation.
  const storage =
    "ics:request:" + id + ":" + kind + (account ? ":" + account : "");
  const [pending, setPending] = useState<string | null>();
  const [recovered, found] = useState("");
  const [opening, editOpening] = useState<string>();
  const [expired, setExpired] = useState(false);
  const taken = useRef(false);
  const [guide, setGuide] = useState<"ready" | "expired">();
  const transferred = useRef(false);
  useEffect(() => {
    if (
      transferred.current ||
      location.hash !== "#guide" ||
      brief ||
      seed ||
      winner ||
      openingKey ||
      (kind !== "reel" && kind !== "carousel")
    )
      return;
    transferred.current = true;
    try {
      const imported = takeGuide(
        sessionStorage,
        { userId, workspaceId: id, account: account ?? null },
        kind,
      );
      if (!imported) {
        setGuide("expired");
        return;
      }
      write(imported.topic);
      aim(imported.intent);
      if (imported.avatarId) target(imported.avatarId);
      setChannel("Instagram");
      setGuide("ready");
      document
        .querySelector<HTMLTextAreaElement>(
          'form.composer textarea[name="topic"]',
        )
        ?.focus();
    } catch {
      setGuide("expired");
    }
  }, [userId, id, account, kind, brief, seed, winner, openingKey]);
  useEffect(() => {
    if (!openingKey || taken.current) return;
    taken.current = true;
    try {
      const line = takeOpening(
        sessionStorage,
        { workspace: id, user: userId, brand: account, kind, post },
        openingKey,
      );
      if (line) {
        editOpening(line);
        if (!post) write((old) => old || line);
        return;
      }
    } catch (error) {
      reportFailure("shelf.read", error);
    }
    setExpired(true);
  }, [openingKey, id, userId, account, kind, post]);
  const problem = opening === undefined ? "" : openingIssue(opening);
  const inFlight = useRef(false);
  useEffect(() => {
    try {
      setPending(sessionStorage.getItem(storage) || null);
    } catch (failure) {
      reportFailure("shelf.read", failure);
      setPending(null);
    }
  }, [storage]);
  function remember(key: string | null) {
    setPending(key);
    try {
      if (key) sessionStorage.setItem(storage, key);
      else sessionStorage.removeItem(storage);
    } catch (failure) {
      reportFailure("shelf.write", failure);
      // A blocked Storage API still allows recovery while this page is open.
    }
  }
  async function recover() {
    if (!pending || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    say("");
    try {
      const status = await checkDraftRequest(id, pending, kind);
      switch (status.state) {
        case "pending":
          say(
            "Still working. Check again shortly. Interrupted requests expire after three minutes.",
          );
          return;
        case "unknown":
          say(
            "No request found yet. Check again in a moment or dismiss to start a new request.",
          );
          return;
        case "done":
          if (short) {
            show("All");
            mark(status.result);
          } else found(status.result);
          break;
        case "unavailable":
          say(
            "The request finished, but the draft is no longer available. Check the content library.",
          );
          break;
        case "failed":
          say(
            "The draft did not finish. Any reserved credits have been released.",
          );
          break;
      }
      remember(null);
    } catch (failure) {
      reportFailure("shelf.status", failure);
      say("Could not check the request. Try again when connected.");
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }
  // Per-tab consent applies to one previously researched topic and account.
  // Consume it before a request and renew only on success. Refreshes of the
  // server data, tab focus, and restoring pending requests never start a job.
  const repeatKey = "ics:repeat:" + userId + ":" + storage;
  const [repeatId, setRepeatId] = useState("");
  const checkedVisit = useRef(false);
  function setRepeat(value: string) {
    try {
      if (value) sessionStorage.setItem(repeatKey, value);
      else sessionStorage.removeItem(repeatKey);
      setRepeatId(value);
      return true;
    } catch (failure) {
      reportFailure("shelf.write", failure);
      say("Couldn’t save the research setting in this tab.");
      return false;
    }
  }
  const research = (key: string) =>
    items.find(
      (i) =>
        i.id === key &&
        i.kind === "trend" &&
        i.data.brandId === account &&
        i.data.links.length > 0,
    )?.data;
  const latest = kind === "trend" ? research(repeatId || fresh) : undefined;
  function startRepeat() {
    let key;
    try {
      key = sessionStorage.getItem(repeatKey);
    } catch (failure) {
      reportFailure("shelf.read", failure);
      return;
    }
    if (!key || !setRepeat("")) return;
    const previous = research(key);
    if (
      !previous ||
      !ai ||
      balance < costs.trend ||
      pending ||
      busy ||
      document.hidden ||
      !navigator.onLine
    ) {
      say("Automatic research paused. Run a new search to enable it again.");
      return;
    }
    write(previous.topic);
    setChannel(previous.platform);
    aim(previous.intent);
    select(previous.offerId ?? "");
    setPaid(true);
    void submit(7, previous);
  }
  useEffect(() => {
    if (
      checkedVisit.current ||
      kind !== "trend" ||
      pending === undefined ||
      sourceId
    )
      return;
    checkedVisit.current = true;
    startRepeat();
  });
  async function submit(count: number, repeated?: Draft) {
    if (busy || pending !== null || inFlight.current) return;
    const key = crypto.randomUUID();
    inFlight.current = true;
    remember(key);
    found("");
    setBusy(true);
    say("");
    try {
      const result = await createDraft(
        id,
        repeated
          ? {
              key,
              account,
              kind: "trend",
              topic: repeated.topic,
              platform: repeated.platform,
              intent: repeated.intent,
              offerId: repeated.offerId,
              mode: repeated.mode,
              count: 7,
              ai: true,
            }
          : {
              key,
              account,
              sourceId,
              opening,
              formatId: spoken ? undefined : brief?.formatId,
              spoken,
              kind,
              topic:
                kind === "trend"
                  ? topic.trim() || "Creator businesses and personal brands"
                  : topic,
              intent,
              avatarId:
                avatarId === undefined && intent === "Sell"
                  ? offers.find((o) => o.id === offer)?.avatarId
                  : avatarId,
              offerId: intent === "Sell" ? offer || undefined : undefined,
              platform: channel,
              mode,
              count,
              ai: paid,
            },
      );
      if ("error" in result) {
        if (!result.pending) remember(null);
        say(result.error);
        return;
      }
      remember(null);
      if (short) {
        show("All");
        if (repeated) setRepeat(result.result);
        mark(result.result);
        router.refresh();
      } else router.push(paths[kind] + "/" + result.result);
    } catch (failure) {
      reportFailure("shelf.generate", failure);
      say(
        "Connection interrupted. Check the original request before creating another draft.",
      );
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }
  const rows = items.filter((i) => filter === "All" || i.intent === filter);
  return (
    <>
      <div className={design ? css.deck : undefined}>
        <form
          className={
            kind === "trend"
              ? "panel fields composer radar-form"
              : "panel fields composer"
          }
          onSubmit={(e) => {
            e.preventDefault();
            void submit(
              Number(new FormData(e.currentTarget).get("count") || 7),
            );
          }}
        >
          {kind === "trend" ? (
            <>
              <Research
                topic={topic}
                write={write}
                channel={channel}
                choose={setChannel}
                paid={paid}
                setPaid={setPaid}
                balance={balance}
                ai={ai}
                disabled={
                  busy || pending !== null || (intent === "Sell" && !offer)
                }
                busy={busy}
                intent={intent}
                aim={aim}
                offers={offers}
                offer={offer}
                select={select}
              />
              {ai && latest && !sourceId && (
                <label className="check radar-repeat">
                  <input
                    type="checkbox"
                    checked={!!repeatId}
                    disabled={
                      busy ||
                      pending !== null ||
                      (!repeatId && balance < costs.trend)
                    }
                    onChange={(e) => setRepeat(e.target.checked ? fresh : "")}
                  />
                  <span>
                    Research “{latest.topic.slice(0, 100)}
                    {latest.topic.length > 100 ? "…" : ""}” on {latest.platform}{" "}
                    each time I open Trend Radar in this tab · {costs.trend}{" "}
                    credits per visit, including reloads
                  </span>
                </label>
              )}
            </>
          ) : (
            <>
              {expired && (
                <p role="status" ref={revealBrief} tabIndex={-1}>
                  This opening is no longer available.{" "}
                  <Link href="/director#lab">Browse post ideas</Link> or start a
                  fresh draft.
                </p>
              )}
              {opening !== undefined && (
                <div ref={revealBrief} tabIndex={-1} className="inset fields">
                  <label>
                    Fixed opening
                    <input
                      disabled={busy || pending !== null}
                      required
                      maxLength={240}
                      value={opening}
                      onChange={(e) => editOpening(e.target.value)}
                    />
                  </label>
                  <small>
                    {problem ||
                      "Your draft will start with these exact words. Add the story or evidence below."}
                  </small>
                  <button
                    type="button"
                    className="secondary small"
                    disabled={busy || pending !== null}
                    onClick={() => editOpening(undefined)}
                  >
                    Release opening
                  </button>
                </div>
              )}
              {brief && <div className="inset">{brief.description}</div>}
              {guide && (
                <div className="inset" role="status">
                  {guide === "ready"
                    ? "Your direction is ready. Review the brief, reader and generation settings."
                    : "The handoff expired or the workspace changed. Reopen your brief."}{" "}
                  <Link href="/guide" className="blue">
                    Return to Infinite Creator Guide →
                  </Link>
                </div>
              )}
              <div className="row">
                <div className="eyebrow blue">
                  {winner
                    ? "Expand a top post"
                    : brief
                      ? "From Trend Radar"
                      : seed
                        ? "From your idea"
                        : guide === "ready"
                          ? "From Infinite Creator Guide"
                          : "From a prompt"}
                </div>
                <Link className="blue text-sm" href="/onboarding">
                  {reader ? reader.slice(0, 65) : "Define your reader →"}
                </Link>
              </div>
              {kind === "carousel" && opening === undefined && (
                <div id="voice" className="actions-inline">
                  <VoiceNote
                    value={topic}
                    disabled={busy || pending !== null}
                    apply={(text) => {
                      write(text);
                      setSpoken(true);
                      say("");
                    }}
                  />
                  {spoken && (
                    <button
                      type="button"
                      className="secondary small"
                      onClick={() => setSpoken(false)}
                    >
                      Use as a regular topic
                    </button>
                  )}
                </div>
              )}
              <label>
                What do you want to say?
                <textarea
                  name="topic"
                  required
                  minLength={2}
                  rows={short ? 2 : 4}
                  maxLength={1800}
                  value={topic}
                  onChange={(e) => write(e.target.value)}
                  placeholder="For example, a ten-minute Sunday reset for busy team leads"
                />
              </label>
              {spoken && (
                <div className="hint">
                  {paid
                    ? "Claude will adapt your transcript into slides."
                    : "Your words will be split into slides for free. Use AI for a rewrite."}{" "}
                  Review the text, then choose Build carousel.
                </div>
              )}
              {pillars.length > 0 && (
                <div className="actions-inline">
                  {pillars.slice(0, 6).map((a, i) => (
                    <button
                      className="secondary small"
                      key={i}
                      type="button"
                      onClick={() => {
                        write(a);
                        setSpoken(false);
                      }}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              )}
              <div className="choices">
                <label>
                  Job
                  <select
                    value={intent}
                    onChange={(e) => aim(e.target.value as Draft["intent"])}
                  >
                    {intents.map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Platform
                  <select
                    value={channel}
                    onChange={(e) =>
                      setChannel(e.target.value as Draft["platform"])
                    }
                  >
                    {platform.map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                </label>
                {
                  <label>
                    Format
                    <select
                      value={mode}
                      onChange={(e) => setMode(e.target.value as Draft["mode"])}
                    >
                      {["Teach", "Story", "List"].map((a) => (
                        <option key={a}>{a}</option>
                      ))}
                    </select>
                  </label>
                }
                {kind === "carousel" && (
                  <label>
                    Slides
                    <select
                      name="count"
                      value={slides}
                      onChange={(e) => resize(Number(e.target.value))}
                    >
                      {[6, 7, 8, 9, 10].map((a) => (
                        <option key={a}>{a}</option>
                      ))}
                    </select>
                  </label>
                )}
                {intent === "Sell" && (
                  <label>
                    Offer
                    <select
                      value={offer}
                      required
                      onChange={(e) => select(e.target.value)}
                    >
                      <option value="">Choose offer</option>
                      {offers.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <CustomerPicker
                people={customers}
                value={avatarId}
                onChange={target}
                defaultId={
                  intent === "Sell"
                    ? offers.find((o) => o.id === offer)?.avatarId
                    : undefined
                }
              />
              {intent === "Sell" && !offers.length && (
                <Link className="blue" href="/offers">
                  Add an offer first →
                </Link>
              )}
              <div className="row">
                <div className="hint">
                  {ai ? (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={paid}
                        onChange={(e) => setPaid(e.target.checked)}
                      />
                      Use AI · {costs[kind]} credits · {balance} available
                    </label>
                  ) : (
                    "Guided template · Free · AI is off"
                  )}
                </div>
                <button disabled={!!problem || busy || pending !== null}>
                  <Sparkles size={19} />
                  {busy ? "Working…" : names[kind]}
                </button>
              </div>
              {paid && (
                <span className="hint">
                  Shares your brief, customer profile, brand, selected offer and
                  enabled examples with Anthropic.
                </span>
              )}
            </>
          )}
          {pending && !busy && (
            <div className="inset fields">
              <span role="status">
                Check your last request without spending more credits.
              </span>
              <div className="actions-inline">
                <button type="button" onClick={recover}>
                  Check request
                </button>
                <button
                  className="secondary"
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Dismiss this check? Any running request can still finish and use its original credits.",
                      )
                    ) {
                      remember(null);
                      say("");
                    }
                  }}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
          {recovered && (
            // Load the committed version independently of the interrupted router request.
            <a className="blue" href={paths[kind] + "/" + recovered}>
              Open recovered draft →
            </a>
          )}
          {error && <p role="alert">{error}</p>}
        </form>
        {design && (
          <section className={css.preview} aria-label="Carousel style preview">
            <div
              className={css.poster}
              style={{
                background: design.palette[0],
                color: design.palette[1],
                fontFamily:
                  design.fonts === "Serif"
                    ? "Georgia,serif"
                    : design.fonts === "Mono"
                      ? "monospace"
                      : "inherit",
              }}
            >
              <small>
                {channel} · {intent}
              </small>
              <div>
                <i style={{ background: design.palette[2] }} />
                <b>
                  {opening ||
                    topic.trim().split(/\s+/).slice(0, 11).join(" ") ||
                    "Your opening line goes here."}
                </b>
              </div>
              <small>01 / {String(slides).padStart(2, "0")}</small>
            </div>
            <span className="eyebrow">Cover preview</span>
            <Link
              title="Open design settings in a new tab"
              target="_blank"
              rel="noopener"
              href="/settings/design"
            >
              {design.palette.map((color, i) => (
                <i key={i} style={{ background: color }} />
              ))}
              {design.name} ↗
            </Link>
          </section>
        )}
      </div>
      {kind === "trend" ? (
        <RadarIndex
          ai={ai}
          topical={topical}
          winners={winners}
          past={history}
          reader={reader}
          pillars={pillars}
          offerNames={offers.map((o) => o.name)}
          workspace={id}
          account={account}
          saved={saved}
          key={items.some((item) => item.id === fresh) ? fresh : ""}
          items={items}
          storage={"ics:radar:" + userId + ":" + id + ":" + (account || "all")}
          fresh={fresh}
        />
      ) : (
        <>
          <div id="recent" className="tabs">
            {["All", ...intents].map((a) => (
              <button
                className={filter === a ? "" : "secondary"}
                aria-pressed={filter === a}
                onClick={() => show(a)}
                key={a}
              >
                {a}
              </button>
            ))}
            <span className="eyebrow ml-auto">{rows.length} recent</span>
          </div>
          {!rows.length &&
            (filter === "All" ? (
              <StudioEmpty
                icon={kind}
                title={
                  kind === "carousel"
                    ? "Your carousel drafts"
                    : kind === "reel"
                      ? "Your reel scripts"
                      : "Your idea drafts"
                }
                actions={
                  <Link
                    href={kind === "idea" ? "/trends" : "/ideas"}
                    className="blue"
                  >
                    {kind === "idea"
                      ? "Explore Trend Radar"
                      : "Browse saved ideas"}{" "}
                    →
                  </Link>
                }
              >
                Build a draft above to save it here. You can reopen it from the
                Content library.
              </StudioEmpty>
            ) : (
              <StudioEmpty
                icon="search"
                title={"No " + filter + " drafts"}
                actions={
                  <button className="secondary" onClick={() => show("All")}>
                    Show all drafts
                  </button>
                }
              >
                Try another goal or create a new draft.
              </StudioEmpty>
            ))}
          <div className="columns">
            {rows.map((row) => {
              const d = row.data;
              if (
                !Array.isArray(d?.lines) ||
                !d.lines.length ||
                !d.lines.every((line) => typeof line === "string") ||
                (short &&
                  (!Array.isArray(d.variants) || !Array.isArray(d.links)))
              )
                return (
                  <article className="panel result" key={row.id}>
                    <span className="eyebrow">
                      Incomplete draft · Version {row.version}
                    </span>
                    <h2>{row.title}</h2>
                    <p>
                      Some content is missing. Report this draft through Help
                      with reference {row.id}. Your other drafts are available.
                    </p>
                  </article>
                );
              return (
                <article className="panel result" key={row.id}>
                  <div className="row">
                    <div className="actions-inline">
                      <IntentChip intent={d.intent} />
                      {d.platform}
                    </div>
                    <span className="hint">
                      {fresh === row.id ? <Check size={18} /> : null}
                      {d.source}
                    </span>
                  </div>
                  <h2>{d.lines[0]}</h2>
                  {short ? (
                    <>
                      <p>{d.caption}</p>
                      <div className="inset">{d.angle}</div>
                      {d.links.map((link) => (
                        <a
                          key={link}
                          className="blue block"
                          href={link}
                          rel="noreferrer"
                          target="_blank"
                        >
                          {new URL(link).hostname} ↗
                        </a>
                      ))}
                      {d.variants.map((a, i) => (
                        <p className="hint" key={i}>
                          Alt · {a}
                        </p>
                      ))}
                      {kind === "idea" && (
                        <details>
                          <summary>Outline</summary>
                          <ol className="list-decimal pl-6">
                            {d.lines.slice(1).map((a, i) => (
                              <li key={i}>{a}</li>
                            ))}
                          </ol>
                        </details>
                      )}
                    </>
                  ) : (
                    <p>
                      {d.lines.length}{" "}
                      {kind === "carousel" ? "slides" : "beats"} · Version{" "}
                      {row.version}
                    </p>
                  )}
                  <div className="actions-inline mt-6">
                    <Link
                      className="button secondary small"
                      href={"/content/" + row.id}
                    >
                      Review & history
                    </Link>
                    {short ? (
                      <>
                        <Link
                          className="button secondary"
                          href={"/carousels?from=" + row.id}
                        >
                          <LayoutGrid size={16} />
                          Carousel
                        </Link>
                        {kind === "idea" && (
                          <Link
                            className="button"
                            href={"/reels?from=" + row.id}
                          >
                            <Video size={16} />
                            Reel script
                          </Link>
                        )}
                      </>
                    ) : (
                      <Link
                        className="button"
                        href={paths[kind] + "/" + row.id}
                      >
                        Edit draft
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
