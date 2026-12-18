"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CircleCheck, ShieldCheck } from "lucide-react";
import { reportFailure } from "@/lib/failures";
import { qualitySummary, replay } from "@/lib/quality-summary";
import { type Rules, violations, writingRules } from "@/lib/writing-rules";
import { qualityReport } from "./save";
import { Edit } from "./form";
import { useQualityTab } from "./tools";
import css from "./director.module.css";

type Report = NonNullable<Awaited<ReturnType<typeof qualityReport>>>;
const options = [
  ["noTags", "No hashtags"],
  ["noEmoji", "No emoji"],
  ["noTestimonials", "No customer attributions"],
  ["salesAction", "Require a next step in sales posts"],
] as const;
const rate = (n: number, d: number) =>
  d ? Math.round((n * 100) / d) + "%" : "—";
function Metrics({ report }: { report: Report }) {
  const now = qualitySummary(report.examples, report.outcomes, true),
    past = qualitySummary(report.examples, report.outcomes, false);
  const cards = [
    [
      "Passed first try",
      rate(now.passed, now.count),
      rate(past.passed, past.count),
      now.passed + " of " + now.count + " AI drafts",
    ],
    [
      "Automatically fixed",
      String(now.repaired),
      String(past.repaired),
      now.blocked + " blocked after retry",
    ],
    [
      "Approved unchanged",
      rate(now.untouched, now.approved),
      rate(past.untouched, past.approved),
      now.untouched + " of " + now.approved + " approvals",
    ],
    [
      "Text edits per draft",
      now.pieces ? (now.rounds / now.pieces).toFixed(1) : "—",
      past.pieces ? (past.rounds / past.pieces).toFixed(1) : "—",
      now.pieces + " saved drafts",
    ],
  ];
  return (
    <section>
      <div className="eyebrow">Last 30 days · Compared with prior 30</div>
      <h2>How much editing did you need?</h2>
      <div className={css.measures}>
        {cards.map(([label, value, previous, detail]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{detail}</small>
            <small>Previous 30 days · {previous}</small>
          </div>
        ))}
      </div>
      {now.reasons.length > 0 ? (
        <p>
          Checks that prompted a retry or stopped a draft ·{" "}
          {now.reasons.map((r) => r.reason + " (" + r.count + ")").join(" · ")}
        </p>
      ) : (
        !now.count && (
          <p>
            First-pass results start with the next AI reel or carousel checked
            for this profile.
          </p>
        )
      )}
      <details>
        <summary>How these numbers work</summary>
        <p>
          AI checks count completed generation requests, including drafts that
          failed both attempts. Failed connections are excluded. Each request
          counts once under the rules in effect at that time.
        </p>
        <p>
          Editing metrics use the latest 100 active reels and carousels created
          in 60 days, including templates. Each saved wording change counts
          once, including autosaves. Layout changes are excluded. Approval uses
          the current review status. A dash means there is no sample.
        </p>
      </details>
    </section>
  );
}
function Replay({ report, rules }: { report: Report; rules: Rules }) {
  const rows = useMemo(() => replay(report.examples, rules), [report, rules]);
  const approvals = rows.filter((r) => r.review === "approved");
  const fails = rows
    .filter((r) => r.issue)
    .sort(
      (a, b) =>
        Number(b.review === "approved") - Number(a.review === "approved"),
    );
  const fixes = rows.filter((r) => r.fixed);
  return (
    <div className="inset">
      <h3>Test against saved drafts</h3>
      <p aria-live="polite">
        {rows.length
          ? rows.length -
            fails.length +
            " of " +
            rows.length +
            " drafts pass · " +
            fixes.length +
            " corrected since the first version"
          : "Your saved reels and carousels will appear here."}
      </p>
      {approvals.length > 0 && (
        <p>
          {approvals.filter((r) => r.issue).length} of {approvals.length}{" "}
          approved posts would be blocked. Saving these rules can stop scheduled
          Instagram posts.
        </p>
      )}
      {!!fails.length && (
        <details>
          <summary>Review {fails.length} affected drafts</summary>
          {fails.map((r) => (
            <article key={r.id}>
              <small>
                {r.review} · {r.issue?.field}
                {r.introduced ? " · introduced by an edit" : ""}
              </small>
              <p>{r.title}</p>
              <p>{r.issue?.advice}</p>
              <Link href={"/content/" + r.id}>Review draft →</Link>
            </article>
          ))}
        </details>
      )}
      {!!fixes.length && (
        <details>
          <summary>See corrections these rules catch</summary>
          {fixes.map((r) => (
            <article key={r.id}>
              <Link href={"/content/" + r.id}>{r.title}</Link>
              <p>First version · {r.before?.advice}</p>
              <small>Current version passes</small>
            </article>
          ))}
        </details>
      )}
      <small>
        Updates as you edit. Checks current and original text against the
        proposed writing rules locally. No AI requests or draft changes.
      </small>
    </div>
  );
}
export default function Quality({
  workspace,
  account,
  label,
  initial,
  revision,
  candidates,
}: {
  workspace: string;
  account: string;
  label: string;
  initial: Rules;
  revision: number;
  candidates: { phrase: string; seen: number; ids: string[] }[];
}) {
  const active = useQualityTab();
  const [refresh, reload] = useState(0);
  const [report, setReport] = useState<Report | null>();
  const [rules, set] = useState(initial);
  const [phrases, write] = useState(initial.banned.join("\n"));
  const [sample, test] = useState("");
  const [caption, describe] = useState("");
  const [selling, sell] = useState(false);
  useEffect(() => {
    if (!active) return;
    let current = true;
    qualityReport(workspace, account)
      .then((value) => {
        if (current) setReport(value);
      })
      .catch((e) => {
        reportFailure("director.save", e);
        if (current) setReport(null);
      });
    return () => {
      current = false;
    };
  }, [workspace, account, active, refresh]);
  const proposed = useMemo(
    () =>
      writingRules.safeParse({
        ...rules,
        banned: [
          ...new Set(
            phrases
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        ],
      }),
    [rules, phrases],
  );
  const preview = proposed.success
    ? violations(
        {
          kind: "reel",
          lines: [sample],
          caption,
          intent: selling ? "Sell" : "Grow",
          variants: [],
        },
        proposed.data,
      )
    : [];
  return (
    <>
      <section id="quality" className={css.lead}>
        <div className="eyebrow">Learning & quality · {label}</div>
        <h2>Set the rules for every draft</h2>
        <p>
          Studio checks new reels and carousels, asks Claude for one correction
          when needed and refunds the credits if both attempts fail. You can
          save work in progress. The rules apply again at review and Instagram
          publishing.
        </p>
      </section>
      {report ? (
        <Metrics report={report} />
      ) : report === null ? (
        <section>
          Couldn’t load the report.{" "}
          <button
            type="button"
            className="secondary small"
            onClick={() => reload((v) => v + 1)}
          >
            Try again
          </button>
        </section>
      ) : (
        <p role="status">Checking draft history…</p>
      )}
      <section>
        <div className={css.heading}>
          <h2>Writing rules</h2>
          <small>
            {revision ? "Saved version " + revision : "Studio defaults"}
          </small>
        </div>
        <p>
          Everyone editing this profile can see these rules. Claude receives
          them when you request an AI draft. Keep private details out. For tone
          and personal examples, use <a href="#brain">Brand Brain</a>.
        </p>
        <Edit
          workspace={workspace}
          account={account}
          section="quality"
          revision={revision}
        >
          <div className={css.grid}>
            <div className="fields">
              <label>
                Maximum words per opening
                <select
                  name="hook"
                  value={rules.hook}
                  onChange={(e) =>
                    set({ ...rules, hook: Number(e.target.value) })
                  }
                >
                  {Array.from({ length: 9 }, (_, i) => (
                    <option key={i} value={i + 3}>
                      {i + 3} words
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Blocked phrases
                <textarea
                  rows={5}
                  name="banned"
                  value={phrases}
                  onChange={(e) => write(e.target.value)}
                  placeholder="One phrase per line"
                />
              </label>
              <small>
                Up to 30 phrases of 80 characters each. Checks whole words
                across case and punctuation. Studio also checks for em dashes,
                exclamations and common stock phrases.
              </small>
              {!proposed.success && (
                <p role="alert">
                  Use 30 or fewer phrases, each with a letter or number and at
                  most 80 characters.
                </p>
              )}
              {options.map(([key, label]) => (
                <label key={key} className="check">
                  <input
                    name={key}
                    type="checkbox"
                    checked={rules[key]}
                    onChange={(e) => set({ ...rules, [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="fields">
              <h3>Try a few lines</h3>
              <label>
                Test opening
                <input
                  value={sample}
                  onChange={(e) => test(e.target.value)}
                  maxLength={240}
                />
              </label>
              <label>
                Test caption
                <textarea
                  value={caption}
                  onChange={(e) => describe(e.target.value)}
                  maxLength={1600}
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={selling}
                  onChange={(e) => sell(e.target.checked)}
                />
                Test as a sales post
              </label>
              <div className="inset" aria-live="polite">
                {!proposed.success ? (
                  "Check your phrase list."
                ) : !sample && !caption ? (
                  "Type a sample to see which rules it triggers."
                ) : preview.length ? (
                  preview.map((v, i) => (
                    <p key={i}>
                      <strong>{v.field}</strong> · {v.advice}
                    </p>
                  ))
                ) : (
                  <span>
                    <CircleCheck size={16} /> Sample passes the writing rules.
                  </span>
                )}
              </div>
            </div>
          </div>
          {!!candidates.length && (
            <details>
              <summary>
                Repeated cuts · {candidates.length} phrases to review
              </summary>
              <p>
                These phrases disappeared from at least three separate edited
                posts and at least two thirds of the drafts containing them.
                Check the examples before adding one.
              </p>
              {candidates.map((c) => (
                <article key={c.phrase}>
                  <strong>“{c.phrase}”</strong>
                  <p>
                    Removed in {c.ids.length} of {c.seen} drafts
                  </p>
                  <div className="actions-inline">
                    {c.ids.slice(0, 3).map((id, i) => (
                      <Link key={id} href={"/content/" + id} target="_blank">
                        Example {i + 1} ↗
                      </Link>
                    ))}
                    <button
                      type="button"
                      className="secondary small"
                      disabled={proposed.data?.banned.includes(c.phrase)}
                      onClick={() =>
                        write([phrases, c.phrase].filter(Boolean).join("\n"))
                      }
                    >
                      Add to blocked phrases
                    </button>
                  </div>
                </article>
              ))}
            </details>
          )}
          {proposed.success && report && (
            <Replay report={report} rules={proposed.data} />
          )}
          <button disabled={!proposed.success}>
            <ShieldCheck size={17} />
            Save writing rules
          </button>
        </Edit>
      </section>
      <section>
        <h3>Keep learning from your work</h3>
        <p>
          Train hook preferences in <a href="#dna">Creative DNA</a>. Review
          openings and caption preferences in <a href="#brain">Brand Brain</a>.
          Compare what audiences responded to in{" "}
          <a href="#experiments">Title tests</a> and review bookings and sales
          in <Link href="/performance">Performance</Link>.
        </p>
      </section>
    </>
  );
}
