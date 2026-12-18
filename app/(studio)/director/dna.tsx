"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  ArrowRight,
  BookOpen,
  SlidersHorizontal,
  Activity,
} from "lucide-react";
import {
  type DNA,
  type Format,
  type ExampleEdit,
  type Themes,
  formats,
  features,
  toneHints,
  reasons,
  reference,
  dnaSchema,
  analyzeReference,
  normalized,
  pairKey,
  styleScore,
  fingerprint,
  evaluateChoices,
  commonQuestion,
} from "@/lib/creative-dna";
import type { performanceEvidence } from "@/lib/dna-evidence";
import type { Example } from "@/lib/db/quality";
import { reportFailure } from "@/lib/failures";
import {
  referencePresets,
  ignoredGroups,
  learnedEdits,
  styleHistory,
} from "@/lib/reel-style";
import { qualityReport, updateDirector } from "./save";
import { useDnaTab } from "./tools";
import css from "./director.module.css";

type Props = {
  workspace: string;
  account: string;
  label: string;
  storage: string;
  learn: boolean;
  goal: string;
  counts?: Themes;
  edits: ExampleEdit[];
  saved: { value: DNA | null; revision: number };
  results: (ReturnType<typeof performanceEvidence> & {
    kind: Format;
    network: string;
  })[];
};
function Device({ storage }: { storage: string }) {
  const [info, show] = useState<string[]>([]);
  useEffect(() => {
    const key = "ics:finish:v1:" + storage + ":history";
    try {
      const rows = styleHistory.parse(
        JSON.parse(localStorage.getItem(key) ?? "[]"),
      );
      const ignored = ignoredGroups.parse(
        JSON.parse(localStorage.getItem(key + ":ignored") ?? "[]"),
      );
      const lock = localStorage.getItem(key + ":lockPauses") === "yes";
      const mixes = referencePresets.parse(
        JSON.parse(
          localStorage.getItem("ics:finish:v1:" + storage + ":references") ??
            "[]",
        ),
      );
      const { evidence } = learnedEdits(rows, ignored);
      show(
        [
          ...mixes.map(
            (m) =>
              m.name +
              " (" +
              [
                m.settings.grade,
                m.settings.speed ? m.settings.speed + "×" : "",
                m.settings.captionZone,
              ]
                .filter(Boolean)
                .join(", ") +
              ")",
          ),
          lock ? "Quiet pauses locked" : "",
          rows.length
            ? rows.length + " recent exports"
            : "No learned exports yet",
          ...evidence
            .filter((e) => !lock || !e.label.includes("pauses"))
            .map((e) => e.label + " · " + e.count + "/" + rows.length),
        ].filter(Boolean),
      );
    } catch (e) {
      reportFailure("video.style", e);
      show(["Can’t read this browser’s editing history."]);
    }
  }, [storage]);
  return (
    <section>
      <h2>Your video style</h2>
      <p>{info.join(" · ")}</p>
      <p>
        In Reel Studio, compare reference videos for color and pace. Turn on
        learning under My editing style to reuse settings from at least three
        exports. These settings stay on this device.
      </p>
      <Link href="/reels#quick-cut" className="blue">
        Edit your video style →
      </Link>
    </section>
  );
}
function Evaluation({
  examples,
  kind,
  dna,
  results,
  goal,
}: {
  examples: Example[];
  kind: Format;
  dna: DNA;
  results: Props["results"];
  goal: string;
}) {
  const test = evaluateChoices(dna.votes, kind);
  return (
    <section>
      <h2>Is personalization helping?</h2>
      <p>
        {test.decided
          ? test.correct +
            " of " +
            test.decided +
            " later choices matched your earlier votes."
          : "No predictions yet. Choose between more hooks with different styles."}{" "}
        Each comparison uses only earlier votes in this format. Repeated lines
        and ties are excluded.
      </p>
      <div className={css.grid}>
        {[true, false].map((flag) => {
          const rows = examples.filter(
            (r) => r.ai && !!r.personalized === flag,
          );
          const approved = rows.filter((r) => r.review === "approved");
          const edited = rows.filter((r) => r.rounds);
          const timed = rows.filter((r) => r.elapsed);
          return (
            <div key={String(flag)} className="inset">
              <h3>{flag ? "With Creative DNA" : "Other AI drafts"}</h3>
              {rows.length ? (
                <>
                  <p>
                    {approved.filter((r) => !r.rounds).length} of{" "}
                    {approved.length} approvals unchanged
                  </p>
                  <small>
                    {edited.length} of {rows.length} posts edited ·{" "}
                    {timed.length
                      ? (
                          timed.reduce((n, r) => n + (r.elapsed ?? 0), 0) /
                          timed.length /
                          60
                        ).toFixed(1) + " min per timed post"
                      : "No timing sample"}
                  </small>
                </>
              ) : (
                <p>No matching drafts yet.</p>
              )}
            </div>
          );
        })}
      </div>
      <small>
        Latest 100 active reels and carousels from 60 days. Time estimates
        include gaps of up to 15 minutes before a text save. Other drafts may
        use Brand Brain. These groups can differ in topic and audience.
      </small>
      <details>
        <summary>Audience response and sales</summary>
        {results
          .filter((r) => r.kind === kind)
          .map((r) => (
            <article key={r.network}>
              <h3>
                {r.network} · {r.size} posts
              </h3>
              <p>
                {r.tested
                  ? r.tested.title +
                    " · " +
                    goal +
                    " rate " +
                    r.tested.high.toFixed(2) +
                    "% vs " +
                    r.tested.low.toFixed(2) +
                    "%. " +
                    r.tested.advice
                  : "No pattern has held up in both earlier and later posts yet."}
              </p>
              {r.tested && (
                <div className="inset">
                  <strong>
                    {r.validation.ready
                      ? "Eligible for draft guidance"
                      : "Observation only"}
                  </strong>
                  <p>
                    {r.validation.hits} of {r.validation.count} dated checks
                    matched this pattern. Each check only uses results measured
                    before the next post. Guidance requires at least eight
                    checks, a conservative success estimate above 50%, and three
                    matches in the latest four.
                  </p>
                  <small>
                    Creative DNA settings and your explicit preferences take
                    priority.
                  </small>
                </div>
              )}
              {r.total > 0 && (
                <p>
                  Earlier patterns correctly placed {r.correct} of {r.total}{" "}
                  later posts above or below the prior median.
                </p>
              )}
              {r.tracked > 0 && (
                <p>
                  {r.leads} leads · {r.bookings} bookings ·{" "}
                  {r.revenue.toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  })}{" "}
                  in recorded external sales across {r.tracked} tracked posts
                </p>
              )}
            </article>
          ))}
        <small>
          Last 90 days, at least one day old and 100 accounts reached. The
          retrospective check compares one opening trait at a time with at least
          four prior posts on either side. It uses current metrics. Associations
          cannot establish cause.
        </small>
      </details>
    </section>
  );
}
export default function DNAStudio({
  workspace,
  account,
  label,
  storage,
  learn,
  goal,
  counts,
  edits,
  saved,
  results,
}: Props) {
  const active = useDnaTab();
  const [kind, choose] = useState<Format>("reel");
  const [report, setReport] = useState<Example[] | null>();
  // A server action may resolve before React commits the refreshed server tree.
  // Keep the acknowledged revision and content together for an immediate next save.
  const [acknowledged, confirmSave] = useState(saved);
  const currentVersion =
    acknowledged.revision > saved.revision ? acknowledged : saved;
  const [optimistic, pending] = useState<DNA>();
  const [tone, setTone] = useState<keyof typeof toneHints | "">("");
  const [busy, wait] = useState(false);
  const [message, tell] = useState("");
  useEffect(() => {
    if (!message || busy) return;
    const timer = setTimeout(() => tell(""), 7000);
    return () => clearTimeout(timer);
  }, [busy, message]);
  const [retry, reload] = useState(0);
  const [left, a] = useState(""),
    [right, b] = useState("");
  const [line, change] = useState("");
  const [why, reason] = useState<keyof typeof reasons>("vague");
  const [name, title] = useState(""),
    [body, write] = useState("");
  useEffect(() => {
    if (!active) return;
    let current = true;
    qualityReport(workspace, account)
      .then((r) => {
        if (current) setReport(r?.examples ?? null);
      })
      .catch((e) => {
        reportFailure("director.save", e);
        if (current) setReport(null);
      });
    return () => {
      current = false;
    };
  }, [active, workspace, account, retry]);
  if (!active) return null;
  const dna = optimistic ?? currentVersion.value ?? dnaSchema.parse({});
  const p = fingerprint(dna, kind, edits);
  const target = commonQuestion(counts);
  const rows = report?.filter((r) => r.latest.kind === kind) ?? [];
  const suggestions = rows.flatMap((r) => {
    if (!r.alternatives?.length) return [];
    const first = r.latest.lines[0];
    const alternate = [r.original.lines[0], ...r.alternatives].find(
      (h) =>
        normalized(h) !== normalized(first) &&
        !dna.votes.some(
          (v) => pairKey(v) === pairKey({ chosen: first, other: h, kind }),
        ),
    );
    return alternate ? [{ first, alternate }] : [];
  });
  async function save(update: Partial<DNA>, confirmation: string) {
    if (busy) return false;
    const parsed = dnaSchema.safeParse({ ...dna, ...update });
    if (!parsed.success) {
      tell("Check for duplicate examples, empty fields or a full list.");
      return false;
    }
    const form = new FormData();
    form.set("revision", String(currentVersion.revision));
    form.set("section", "dna");
    form.set("dna", JSON.stringify(parsed.data));
    pending(parsed.data);
    wait(true);
    tell("Saving…");
    try {
      const result = await updateDirector(workspace, account, form);
      if (result === "Saved")
        confirmSave({
          revision: currentVersion.revision + 1,
          value: parsed.data,
        });
      tell(result === "Saved" ? confirmation : result);
      return result === "Saved";
    } catch (e) {
      reportFailure("director.save", e);
      tell("Couldn’t confirm the change. Reload to check before retrying.");
      return false;
    } finally {
      pending(undefined);
      wait(false);
    }
  }
  async function vote(chosen: string, other: string) {
    if (
      await save(
        {
          votes: [
            ...dna.votes,
            { kind, chosen, other, tone: tone || undefined },
          ],
        },
        "Preference saved.",
      )
    ) {
      a("");
      setTone("");
      b("");
    }
  }
  const sample = analyzeReference(body);
  const canVote =
    !!normalized(left) &&
    !!normalized(right) &&
    normalized(left) !== normalized(right) &&
    dna.votes.length < 36;
  const diff = styleScore(p, left) - styleScore(p, right);
  const preview = canVote && diff ? (diff > 0 ? "A" : "B") : null;
  return (
    <div className={css.dna}>
      <section id="dna" className={css.lead}>
        <div className="eyebrow">Creative DNA · {label}</div>
        <h2>Teach Studio what sounds like you</h2>
        <p>
          Choose an opening you’d use, show a reference, or flag a line to
          avoid. Each format learns separately. Try a few examples before you
          turn it on.
        </p>
        <div className="actions-inline">
          {formats.map((k) => (
            <button
              type="button"
              key={k}
              disabled={busy}
              className={kind === k ? "small" : "secondary small"}
              aria-pressed={kind === k}
              onClick={() => {
                if (kind === k) return;
                if (
                  (left || right || body || name || line) &&
                  !window.confirm(
                    "Switch format and discard the examples you haven’t saved?",
                  )
                )
                  return;
                setTone("");
                choose(k);
                a("");
                b("");
                change("");
                write("");
                title("");
                tell("");
              }}
            >
              {k === "reel" ? "Reels" : "Carousels"}
            </button>
          ))}
        </div>
      </section>
      <div className={css.measures}>
        {[
          [p.votes, "Hook choices"],
          [p.edits, "Edited drafts"],
          [p.refs.length, "References"],
          [p.spans.filter((v) => v.advice).length, "Active traits"],
        ].map(([n, label]) => (
          <div key={label}>
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <fieldset className={css.dna} disabled={busy}>
        <section>
          <div className={css.heading}>
            <h2>Personalization</h2>
            <small>
              {currentVersion.revision
                ? "Saved version " + currentVersion.revision
                : "Off by default"}
            </small>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={dna.enabled}
              onChange={(e) =>
                save(
                  { enabled: e.target.checked },
                  e.target.checked
                    ? "Creative DNA enabled."
                    : "Creative DNA paused.",
                )
              }
            />
            Use Creative DNA for new AI posts
          </label>
          <p>
            Applies to both formats for this profile when a manager generates a
            fresh draft. Fixed openings, rewrites and reader-specific drafts are
            excluded. Managers can see saved examples. Claude receives style
            guidance. Reference text and rejected lines stay in Studio.
          </p>
          <details>
            <summary>Choose additional signals</summary>
            <label className="check">
              <input
                type="checkbox"
                checked={dna.audience}
                onChange={(e) =>
                  save(
                    { audience: e.target.checked },
                    "Audience preference saved.",
                  )
                }
              />
              Use recurring Instagram questions
            </label>
            <p>
              {target
                ? target.count +
                  " conversations about " +
                  target.name +
                  " in 30 days."
                : "A theme needs three separate conversations in 30 days."}{" "}
              Only the topic is shared, with no message text.
            </p>
            <label className="check">
              <input
                type="checkbox"
                checked={dna.outcomes}
                onChange={(e) =>
                  save(
                    { outcomes: e.target.checked },
                    "Performance preference saved.",
                  )
                }
              />
              Suggest patterns that held up over time
            </label>
            <p>
              Uses {goal.toLowerCase()} for the same platform and format on new
              topics when edit learning is enabled. See Audience response below.
            </p>
          </details>
        </section>
        <section>
          <div className={css.heading}>
            <h2>Which would you post?</h2>
            <small>
              {p.votes} choices · {p.edits} edited drafts
            </small>
          </div>
          <p>
            Compare two openings for the same post. The winner teaches Studio
            which traits to favor. The other option stays available.
          </p>
          {suggestions.length > 0 && (
            <label>
              Start from a saved post
              <select
                value=""
                onChange={(e) => {
                  const pair = suggestions[Number(e.target.value)];
                  if (pair) {
                    a(pair.first);
                    b(pair.alternate);
                  }
                }}
              >
                <option value="" disabled>
                  Choose a post
                </option>
                {suggestions.map((v, i) => (
                  <option key={i} value={i}>
                    {v.first}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Why do you prefer it? (optional)
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value as typeof tone)}
            >
              <option value="">Learn from the wording</option>
              <option value="wit">It has my sense of humor</option>
              <option value="warmth">It sounds warmer</option>
              <option value="energy">It has more energy</option>
              <option value="quiet">It feels more understated</option>
              <option value="specificity">It gives a concrete detail</option>
            </select>
          </label>
          <div className={css.grid}>
            {(
              [
                ["A", left, a, right],
                ["B", right, b, left],
              ] as const
            ).map(([key, value, update, other]) => (
              <div key={key} className={css.option}>
                <label>
                  Opening {key}
                  <input
                    maxLength={240}
                    value={value}
                    placeholder={
                      key === "A"
                        ? "What made you hit publish?"
                        : "My first post took three hours."
                    }
                    onChange={(e) => update(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="secondary small"
                  disabled={!canVote}
                  onClick={() => vote(value, other)}
                >
                  <Check size={16} />I prefer {key}
                </button>
              </div>
            ))}
          </div>
          {dna.votes.length >= 36 && (
            <p>
              All 36 comparison slots are full. Forget a comparison to add
              another.
            </p>
          )}
          {canVote && (
            <details>
              <summary>Preview Studio’s choice</summary>
              <p>
                {preview
                  ? "Studio favors " +
                    preview +
                    " based on the current fingerprint."
                  : "These lines tie on the current preferences."}
              </p>
            </details>
          )}
          <details>
            <summary>Reject an opening · {p.rejects.length} remembered</summary>
            <p>
              Studio checks every proposed hook for this wording, ignoring
              punctuation and case, and requests a rewrite if it returns.
            </p>
            {[left, right].some(Boolean) && (
              <div className="actions-inline">
                {[left, right].map(
                  (v, i) =>
                    v && (
                      <button
                        key={i}
                        className="secondary small"
                        onClick={() => change(v)}
                      >
                        Use opening {i ? "B" : "A"}
                      </button>
                    ),
                )}
              </div>
            )}
            <label>
              Opening to avoid
              <input
                maxLength={240}
                value={line}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            <label>
              What went wrong?
              <select
                value={why}
                onChange={(e) => reason(e.target.value as keyof typeof reasons)}
              >
                {Object.entries(reasons).map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="secondary small"
              disabled={!normalized(line) || dna.rejects.length >= 18}
              onClick={async () => {
                if (
                  await save(
                    {
                      rejects: [
                        ...dna.rejects,
                        { kind, opening: line, reason: why },
                      ],
                    },
                    "Rejection saved.",
                  )
                )
                  change("");
              }}
            >
              Remember rejection
            </button>
            {dna.rejects.length >= 18 && (
              <p>Forget an opening to make room for another.</p>
            )}
            {dna.rejects.map(
              (r, i) =>
                r.kind === kind && (
                  <article key={i}>
                    <strong>{r.opening}</strong>
                    <p>{reasons[r.reason]}</p>
                    <button
                      className="secondary small"
                      onClick={() =>
                        save(
                          { rejects: dna.rejects.filter((_, n) => n !== i) },
                          "Rejection removed.",
                        )
                      }
                    >
                      Forget rejection
                    </button>
                  </article>
                ),
            )}
          </details>
          <details>
            <summary>Review your choices · {p.votes}</summary>
            {dna.votes.map(
              (v, i) =>
                v.kind === kind && (
                  <article key={i}>
                    <strong>Chosen · {v.chosen}</strong>
                    <p>Compared with · {v.other}</p>
                    {v.tone && <p>{toneHints[v.tone]}</p>}
                    <button
                      className="secondary small"
                      onClick={() =>
                        save(
                          { votes: dna.votes.filter((_, n) => i !== n) },
                          "Choice removed.",
                        )
                      }
                    >
                      Forget comparison
                    </button>
                  </article>
                ),
            )}
          </details>
        </section>
        <section>
          <h2>
            <BookOpen size={21} /> Inspiration library
          </h2>
          <p>
            Paste a {kind === "reel" ? "reel transcript" : "carousel"} with one
            beat or slide per line. Studio studies the structure and flags eight
            consecutive matching words in new AI drafts.
          </p>
          <label>
            Reference name
            <input
              value={name}
              maxLength={60}
              onChange={(e) => title(e.target.value)}
            />
          </label>
          <label>
            Reference text
            <textarea
              rows={4}
              value={body}
              maxLength={1200}
              onChange={(e) => write(e.target.value)}
              placeholder="Paste at least eight words. Leave out private information."
            />
          </label>
          {body.trim() && (
            <p className="inset">
              {sample.lines} beats · {sample.mean} words per beat ·{" "}
              {sample.close} close
              {sample.traits.map((k) => " · " + features[k].label)}
            </p>
          )}
          <button
            className="secondary small"
            disabled={
              dna.references.length >= 6 ||
              !reference.safeParse({ kind, title: name, body }).success
            }
            onClick={async () => {
              if (
                await save(
                  {
                    references: [
                      ...dna.references,
                      { kind, title: name, body },
                    ],
                  },
                  "Reference saved.",
                )
              ) {
                title("");
                write("");
              }
            }}
          >
            Save reference
          </button>
          <p>
            <small>
              {dna.references.length} of 6 saved across both formats
            </small>
          </p>
          {dna.references.map((r, i) => {
            if (r.kind !== kind) return null;
            const stats = analyzeReference(r.body);
            return (
              <details key={i}>
                <summary>
                  {r.title} · {stats.mean} words per beat
                </summary>
                <p>{r.body}</p>
                <button
                  className="secondary small"
                  onClick={() =>
                    save(
                      { references: dna.references.filter((_, n) => n !== i) },
                      "Reference removed.",
                    )
                  }
                >
                  Forget reference
                </button>
              </details>
            );
          })}
        </section>
        <section>
          <h2>
            <SlidersHorizontal size={21} /> Your writing fingerprint
          </h2>
          <p>
            {p.cadence ? "Typical beat length · " + p.cadence + " words. " : ""}
            {p.captions ? "Typical caption · " + p.captions + " words. " : ""}
            Studio suggests a preference after three comparisons or edits with
            at least 75% agreement, or two consistent references. Pin a
            direction to give it priority when ranking hooks. Ignore removes
            that trait from ranking.
          </p>
          {p.tone && <p className="inset">{p.tone}</p>}
          {p.spans
            .filter((v) => v.advice)
            .map((v) => (
              <p key={v.feature}>
                <Check size={15} /> {v.advice}
              </p>
            ))}
          <details>
            <summary>Inspect and adjust all eight traits</summary>
            <div className={css.grid}>
              {p.spans.map((v) => (
                <div className={css.option} key={v.feature}>
                  <label>
                    {features[v.feature].label}
                    <select
                      value={v.pin ?? "auto"}
                      onChange={(e) => {
                        const mode = e.target.value;
                        const pins = dna.pins.filter(
                          (t) => t.feature !== v.feature || t.kind !== kind,
                        );
                        if (
                          mode === "ignore" ||
                          mode === "yes" ||
                          mode === "no"
                        )
                          pins.push({ kind, feature: v.feature, mode });
                        void save({ pins }, "Fingerprint updated.");
                      }}
                    >
                      <option value="auto">Learn automatically</option>
                      <option value="yes">Pin · favor</option>
                      <option value="no">Pin · avoid</option>
                      <option value="ignore">Ignore</option>
                    </select>
                  </label>
                  <small>
                    {v.count
                      ? v.positive +
                        " of " +
                        v.count +
                        " changes favor this trait"
                      : "No deciding changes"}{" "}
                    · {v.inspiration} references
                  </small>
                  <p>
                    {v.advice ??
                      (v.pin === "ignore" ? "Ignored" : "Still learning")}
                  </p>
                </div>
              ))}
            </div>
          </details>
          <details>
            <summary>Inspect saved edits · {p.edits}</summary>
            <p>
              {learn
                ? "Up to 20 recent text saves per eligible draft. Only consistent changes count. Reversals and repeated autosaves cannot multiply a preference."
                : "Edit learning is off in voice training."}
            </p>
            {edits
              .filter((e) => e.kind === kind)
              .map((e) => (
                <article key={e.id}>
                  <Link href={"/content/" + e.id}>
                    {e.original[0]} <ArrowRight size={14} /> {e.revised[0]}
                  </Link>
                  {e.steps?.map((v) => (
                    <p key={v.version}>
                      v{v.version} · {v.opening} · {v.captionWords} caption
                      words
                    </p>
                  ))}
                </article>
              ))}
          </details>
          <p>
            Set required checks under{" "}
            <a className="blue" href="#quality">
              Quality
            </a>
            . Manage examples and reset edit history in{" "}
            <a className="blue" href="#brain">
              Brand Brain
            </a>
            .
          </p>
        </section>
        <section>
          <h3>
            <Activity size={18} /> Training controls
          </h3>
          <p>
            Clear both formats for this profile, including choices, rejections,
            pins and references. Saved posts, Brand Brain and editing history
            stay intact.
          </p>
          <button
            className="secondary small"
            onClick={() => {
              if (
                window.confirm(
                  "Clear Creative DNA for both formats and switch personalization off?",
                )
              )
                void save(dnaSchema.parse({}), "Creative DNA cleared.");
            }}
          >
            Clear Creative DNA
          </button>
        </section>
      </fieldset>
      {message && (
        <div role="status" className={css.notice}>
          {message}
        </div>
      )}
      {report ? (
        <Evaluation
          kind={kind}
          dna={dna}
          examples={rows}
          results={results}
          goal={goal}
        />
      ) : report === null ? (
        <button onClick={() => reload((n) => n + 1)}>Retry history</button>
      ) : (
        <p>Reading draft history…</p>
      )}
      {kind === "reel" && <Device storage={storage} />}
    </div>
  );
}
