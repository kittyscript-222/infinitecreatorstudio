"use client";
import { reportFailure } from "@/lib/failures";
import Link from "next/link";
import { useState, useEffect } from "react";
import {
  cleanKeyword,
  keywordWarning,
  policy,
  replyPlan,
  replyHour,
  type defaults,
  type RuleOffer,
} from "@/lib/reply-rules";
import Voice, { Player, type NoteActions } from "./voice";
type Product = RuleOffer & { note?: string };
import styles from "./rules.module.css";

type Settings = typeof defaults;
const hours = Array.from({ length: 25 }, (_, i) => (
  <option key={i} value={i}>
    {i === 24 ? "24:00 · Midnight" : String(i).padStart(2, "0") + ":00"}
  </option>
));
export default function Rules({
  saveNote,
  listen,
  connected,
  initial,
  revision,
  save,
  products,
  auto,
  publicReply,
  delivery,
}: NoteActions & {
  connected: boolean;
  initial: Settings;
  revision: number;
  products: Product[];
  auto: boolean;
  publicReply: boolean;
  delivery: boolean;
  save: (value: Settings, rev: number) => Promise<string>;
}) {
  const [saved, setSaved] = useState({ value: initial, rev: revision });
  const [draft, set] = useState(initial);
  const [pending, busy] = useState(false);
  const [error, fail] = useState("");
  const [zones, setZones] = useState<string[]>([]);
  useEffect(() => {
    setZones(["UTC", ...(Intl.supportedValuesOf?.("timeZone") ?? [])]);
  }, []);
  const dirty = (Object.keys(saved.value) as (keyof Settings)[]).some(
    (k) => draft[k] !== saved.value[k],
  );
  const update = (change: Partial<Settings>) => {
    fail("");
    set({ ...draft, ...change });
  };
  const mode = !draft.enabled
    ? "manual"
    : draft.automatic
      ? "automatic"
      : "assisted";
  const parsed = policy.safeParse(draft);
  const problem =
    draft.opens >= draft.closes
      ? "End hour must be later than start hour."
      : !parsed.success
        ? "Choose a valid time zone, such as America/Lima."
        : draft.automatic && !auto
          ? "Autopilot is unavailable. Choose Manual or Assisted to save."
          : draft.acknowledge && !publicReply
            ? "Public replies are unavailable. Clear the public reply setting to save."
            : "";
  async function submit() {
    if (!dirty || pending || problem || !parsed.success) return;
    busy(true);
    fail("");
    try {
      const message = await save(parsed.data, saved.rev);
      if (message) fail(message);
      else {
        setSaved({ value: parsed.data, rev: saved.rev + 1 });
        set(parsed.data);
      }
    } catch (failure) {
      reportFailure("automation.save", failure);
      fail("Could not confirm the save. Reload to check the latest rules.");
    } finally {
      busy(false);
    }
  }
  return (
    <div className={"columns " + styles.layout}>
      <form
        className="panel fields"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="row">
          <h2>Inbox rules</h2>
          <span className="chip" role="status">
            {pending
              ? "Saving…"
              : dirty
                ? "Unsaved changes"
                : saved.rev
                  ? "Rules saved"
                  : "Default rules"}
          </span>
        </div>
        <fieldset disabled={pending} className={styles.stack}>
          <label>
            Reply mode
            <select
              value={mode}
              onChange={(e) =>
                update({
                  enabled: e.target.value !== "manual",
                  automatic: e.target.value === "automatic",
                  acknowledge: false,
                })
              }
            >
              <option value="manual">Manual · pause replies</option>
              <option value="assisted">Assisted · review each reply</option>
              <option value="automatic" disabled={!auto}>
                Autopilot · eligible replies only
              </option>
            </select>
          </label>
          <p className="hint">
            {!delivery
              ? "You can save and test rules here. Live sending is off."
              : !auto
                ? "Autopilot requires server activation."
                : "Live replies require account permissions and an active inbox."}
          </p>
          {draft.automatic && (
            <>
              <p className="hint">
                Eligible comments receive a private offer reply. Matching voice
                notes use no credits. For other DMs, Anthropic receives the
                latest message, voice summary and offer instructions. Each
                generated DM uses one credit.
              </p>
              {(publicReply || draft.acknowledge) && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.acknowledge}
                    onChange={(e) => update({ acknowledge: e.target.checked })}
                  />
                  After a successful keyword DM, reply publicly with “Thanks. I
                  sent you a private message.”
                </label>
              )}
            </>
          )}
          <label>
            Time zone
            <input
              list="reply-zones"
              required
              maxLength={80}
              value={draft.zone}
              onChange={(e) => update({ zone: e.target.value })}
            />
          </label>
          <datalist id="reply-zones">
            {zones.map((z) => (
              <option value={z} key={z} />
            ))}
          </datalist>
          <div className="pair">
            <label>
              Start hour
              <select
                value={draft.opens}
                onChange={(e) => update({ opens: +e.target.value })}
              >
                {hours.slice(0, 24)}
              </select>
            </label>
            <label>
              End hour
              <select
                value={draft.closes}
                onChange={(e) => update({ closes: +e.target.value })}
              >
                {hours.slice(1)}
              </select>
            </label>
          </div>
          <div className="actions-inline">
            <button
              type="button"
              className="secondary small"
              onClick={() => update({ opens: 0, closes: 24 })}
            >
              All day
            </button>
            <button
              type="button"
              className="secondary small"
              onClick={() =>
                update({
                  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                })
              }
            >
              Use my time zone
            </button>
          </div>
          <label>
            Maximum replies per conversation
            <select
              value={draft.cap}
              onChange={(e) => update({ cap: +e.target.value })}
            >
              {Array.from({ length: 10 }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <p className="hint">
            Replies close 24 hours after the latest incoming message, even
            during reply hours.
          </p>
          {(problem || error) && <p role="alert">{problem || error}</p>}
          <button disabled={!dirty || !!problem}>
            {draft.automatic && !saved.value.automatic
              ? "Enable autopilot for all accounts"
              : "Save rules"}
          </button>
          {dirty && (
            <button
              type="button"
              className="secondary"
              onClick={() => update(saved.value)}
            >
              Discard changes
            </button>
          )}
        </fieldset>
      </form>
      <Preview
        saveNote={saveNote}
        listen={listen}
        live={auto && connected && saved.value.automatic}
        rule={parsed.data}
        products={products}
      />
    </div>
  );
}
function ListenToMatch({
  listen,
  offer,
  id,
}: {
  listen: NoteActions["listen"];
  offer: string;
  id: string;
}) {
  const [clip, setClip] = useState<Blob>();
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  async function load() {
    setFailed(false);
    setWaiting(true);
    try {
      const data = await listen(offer, id);
      if (!data) throw Error("Recording unavailable");
      setClip(new Blob([new Uint8Array(data)], { type: "audio/mpeg" }));
    } catch (error) {
      reportFailure("automation.voice", error);
      setFailed(true);
    } finally {
      setWaiting(false);
    }
  }
  return clip ? (
    <Player audio={clip} />
  ) : (
    <>
      <button
        type="button"
        className="secondary small"
        disabled={waiting}
        onClick={load}
      >
        {waiting ? "Loading recording…" : "Preview matched recording"}
      </button>
      {failed && (
        <p role="alert">
          Couldn’t load the recording. Refresh to check for changes.
        </p>
      )}
    </>
  );
}
function Preview({
  saveNote,
  listen,
  live,
  rule,
  products,
}: NoteActions & { live: boolean; rule?: Settings; products: Product[] }) {
  const active = products.filter((o) => cleanKeyword(o.keyword));
  const [batch, showBatch] = useState(false);
  const [simulate, simulateAuto] = useState(false);
  const [body, write] = useState(active[0]?.keyword || "Tell me more");
  const [channel, choose] = useState("Comment");
  const [age, setAge] = useState(0),
    [turns, setTurns] = useState(0);
  const [hour, setHour] = useState(-1);
  const [now, tick] = useState<Date>();
  useEffect(() => {
    tick(new Date());
    const timer = setInterval(() => tick(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const current = rule && now ? replyHour(now, rule.zone) : undefined;
  const plan =
    rule && now && body.trim()
      ? replyPlan(
          { body, channel, sent: new Date(+now - age * 3600000) },
          { turns, stage: "New", product: null, blocked: false, paused: false },
          products,
          simulate ? { ...rule, enabled: true } : rule,
          now,
          hour < 0 ? current : hour,
        )
      : null;
  const audio =
    (simulate || rule?.automatic) &&
    !plan?.reason &&
    !plan?.comment &&
    plan?.offer?.note;
  return (
    <div className={styles.stack}>
      <section className="panel fields">
        <div className="row">
          <h2>Test your rules</h2>
          <span className="chip chip-accent">Preview only</span>
        </div>
        <p className="hint">
          Try a new conversation with your current settings before saving.
          Samples stay on this device. No messages sent or credits used.
        </p>
        {rule && now && active.length > 0 && (
          <details onToggle={(e) => showBatch(e.currentTarget.open)}>
            <summary>Check every keyword</summary>
            <p className="hint">
              Preview new conversations during opening hours with replies
              enabled. Each test checks the selected offer and whether the rules
              allow or block a reply. Delivery and generated copy are outside
              this check.
            </p>
            {batch &&
              active
                .filter((p) => !p.archived)
                .map((o) => {
                  const checks = [
                    {
                      title: "New DM",
                      channel: "DM",
                      body: o.keyword,
                      expected: "",
                    },
                    {
                      title: "Comment",
                      channel: "Comment",
                      body: o.keyword,
                      expected: "",
                    },
                    {
                      title: "Opt-out",
                      channel: "DM",
                      body: o.keyword + " stop",
                      expected: "Opted out",
                    },
                    {
                      title: "Expired DM",
                      channel: "DM",
                      body: o.keyword,
                      expected: "Outside the 24-hour reply window",
                      expired: true,
                    },
                    {
                      title: "At reply limit",
                      channel: "DM",
                      body: o.keyword,
                      expected: "Reply limit reached",
                      limit: true,
                    },
                  ].map((t) => {
                    const outcome = replyPlan(
                      {
                        body: t.body,
                        channel: t.channel,
                        sent: t.expired ? new Date(+now - 86400000) : now,
                      },
                      {
                        turns: t.limit ? rule.cap : 0,
                        stage: "New",
                        product: null,
                        blocked: false,
                        paused: false,
                      },
                      products,
                      { ...rule, enabled: true },
                      now,
                      rule.opens,
                    );
                    const pass =
                      outcome.reason === t.expected &&
                      (!!t.expected ||
                        (outcome.offer?.id === o.id && !!outcome.suggestion));
                    return {
                      title: t.title,
                      pass,
                      detail:
                        outcome.reason ||
                        (outcome.offer?.id !== o.id
                          ? "Unexpected offer"
                          : outcome.suggestion
                            ? "Matched"
                            : "Review offer text"),
                    };
                  });
                  return (
                    <details key={o.id}>
                      <summary>
                        {o.name} · {checks.filter((c) => c.pass).length}/
                        {checks.length} passed
                      </summary>
                      {checks.map((c) => (
                        <p className="hint" key={c.title}>
                          {c.pass ? "Pass" : "Check"} · {c.title} · {c.detail}
                        </p>
                      ))}
                    </details>
                  );
                })}
          </details>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={simulate}
            onChange={(e) => simulateAuto(e.target.checked)}
          />
          Simulate Autopilot without changing my rules
        </label>
        {simulate && (
          <p className="hint">
            Preview uses your hours and reply limit. Live settings stay
            unchanged.
          </p>
        )}
        <div className="pair">
          <label>
            Incoming message
            <select value={channel} onChange={(e) => choose(e.target.value)}>
              <option>Comment</option>
              <option value="DM">Direct message</option>
            </select>
          </label>
          <label>
            Test hour
            <select value={hour} onChange={(e) => setHour(+e.target.value)}>
              <option value="-1">
                Now
                {current !== undefined
                  ? " · " +
                    new Intl.DateTimeFormat("en-GB", {
                      timeZone: rule?.zone,
                      hour: "2-digit",
                      minute: "2-digit",
                      hourCycle: "h23",
                    }).format(now)
                  : ""}
              </option>
              {hours.slice(0, 24)}
            </select>
          </label>
        </div>
        <label>
          Sample text
          <textarea
            id="rule-sample"
            rows={2}
            maxLength={1000}
            value={body}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <div className="actions-inline">
          {["STOP", "Talk to a person"].map((v) => (
            <button
              className="secondary small"
              key={v}
              onClick={() => write(v)}
            >
              {v}
            </button>
          ))}
        </div>
        <details>
          <summary>Message age and previous replies</summary>
          <div className="pair">
            <label>
              Received
              <select value={age} onChange={(e) => setAge(+e.target.value)}>
                {[0, 1, 12, 23, 24, 48].map((n) => (
                  <option value={n} key={n}>
                    {n ? n + "h ago" : "Just now"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Previous replies
              <select value={turns} onChange={(e) => setTurns(+e.target.value)}>
                {Array.from({ length: 11 }, (_, i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </label>
          </div>
        </details>
        <div className={styles.result} role="status" aria-live="polite">
          <div className="eyebrow">Rule result</div>
          {!plan ? (
            <p>
              {rule
                ? "Enter sample text to test a reply."
                : "Check your hours and time zone."}
            </p>
          ) : (
            <>
              <strong>
                {plan.reason ||
                  (plan.comment && !plan.suggestion
                    ? "Offer text needs review"
                    : audio
                      ? "Voice note selected"
                      : simulate || rule?.automatic
                        ? "Eligible for automatic review"
                        : "Ready for your review")}
              </strong>
              {plan.offer && <p>Offer · {plan.offer.name}</p>}
              {audio && plan.offer && (
                <>
                  <p>Saved voice note · no AI credit used</p>
                  <ListenToMatch
                    key={audio}
                    listen={listen}
                    offer={plan.offer.id}
                    id={audio}
                  />
                </>
              )}
              {!audio && !plan.reason && plan.suggestion && (
                <p>
                  {plan.comment ? "Private reply" : "Example before AI writing"}{" "}
                  · {plan.suggestion}
                </p>
              )}
              {plan.reason === "Choose an active offer" && (
                <p>Try one of the keywords below or set a keyword in Offers.</p>
              )}
            </>
          )}
        </div>
        <Link className="blue" href="/agents">
          Open inbox →
        </Link>
      </section>
      <section className="panel fields">
        <h2>Offer keywords &amp; voice notes</h2>
        <p className="hint">
          Record a reply for a direct message. Comments still receive a private
          text reply. Voice notes save separately from inbox rules.
        </p>
        <p className="hint">
          {active.length
            ? "Select a keyword to try it above. Multiple matches need a person."
            : "Add a keyword to an offer so a comment can start a private conversation."}
        </p>
        {products.map((o) => (
          <div key={o.id} className={styles.stack}>
            <div className="row">
              <strong>{o.name}</strong>
              {cleanKeyword(o.keyword) ? (
                <button
                  className="secondary small"
                  onClick={() => {
                    write(o.keyword);
                    document.getElementById("rule-sample")?.focus();
                  }}
                >
                  {o.keyword}
                </button>
              ) : (
                <span className="hint">No usable keyword</span>
              )}
              <span className="hint">
                {keywordWarning(
                  o.keyword,
                  active.filter((a) => a.id !== o.id),
                )}
              </span>
            </div>
            {o.note && (
              <button
                type="button"
                className="secondary small"
                onClick={() => {
                  choose("DM");
                  write(o.keyword);
                  setAge(0);
                  setTurns(0);
                  setHour(rule?.opens ?? -1);
                  simulateAuto(true);
                  document.getElementById("rule-sample")?.focus();
                }}
              >
                Test voice reply · {o.keyword}
              </button>
            )}
            {cleanKeyword(o.keyword) && (
              <Voice
                key={o.keyword}
                live={live}
                id={o.note}
                offer={o.id}
                keyword={o.keyword}
                saveNote={saveNote}
                listen={listen}
              />
            )}
          </div>
        ))}
        <Link className="blue" href="/offers">
          Manage offers and keywords →
        </Link>
      </section>
    </div>
  );
}
