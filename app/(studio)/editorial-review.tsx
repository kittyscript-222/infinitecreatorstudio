"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { editorialDesk, polish } from "@/lib/editorial-desk";
import { choices } from "@/lib/creator-taste";
import type { Draft } from "@/lib/ai/model";
import type { Rules } from "@/lib/writing-rules";
import { reportFailure } from "@/lib/failures";
import { teach } from "./teach";
import css from "./editorial.module.css";
type Scope = Omit<Parameters<typeof teach>[0], "choice" | "phrase">;
export default function EditorialReview({
  previous,
  draft,
  rules,
  apply,
  locked,
  teachAt,
  dirty,
  focus,
  onKeep,
  keep,
}: {
  draft: Draft;
  previous: string[];
  rules: Rules;
  apply: (v: Draft) => void;
  locked: boolean;
  teachAt?: Scope;
  dirty: boolean;
  focus: (n: number) => void;
  onKeep: (ids: number[]) => void;
  keep: number[];
}) {
  const { jobs, flags, weakest, score } = useMemo(
    () => editorialDesk(draft, rules, previous),
    [draft, rules, previous],
  );
  const [preview, show] = useState(false);
  const revision = useMemo(
    () => (preview ? polish(draft, rules, keep, previous) : null),
    [preview, draft, rules, keep, previous],
  );
  const [phrase, write] = useState(""),
    [message, say] = useState(""),
    [saving, wait] = useState(false);
  const router = useRouter();
  async function vote(choice: Parameters<typeof teach>[0]["choice"]) {
    if (!teachAt || saving || dirty || locked) return;
    if (
      choice === "Clear profile ratings" &&
      !confirm("Clear this profile’s saved draft ratings for the whole team?")
    )
      return;
    if (
      choice === "Never use this phrase" &&
      !confirm(
        "Block this phrase in generated drafts and reviews for the entire profile?",
      )
    )
      return;
    wait(true);
    try {
      const result = await teach({ ...teachAt, choice, phrase });
      say(result);
      if (result.startsWith("Blocked")) {
        write("");
        router.refresh();
      }
    } catch (error) {
      reportFailure("editor.teach", error);
      say("Couldn’t confirm your feedback. Reload before retrying.");
    } finally {
      wait(false);
    }
  }
  const lines = [...draft.lines, draft.caption];
  const name = (i: number) =>
    i === draft.lines.length
      ? "Caption"
      : (draft.kind === "reel" ? "Beat " : "Slide ") + (i + 1);
  return (
    <details className={css.panel}>
      <summary>
        Editorial review · {score}/100
        {flags.length ? " · " + flags.length + " checks" : ""}
      </summary>
      <div className="fields">
        <p>
          These writing checks measure the current draft. Use the performance
          forecast for audience estimates. Verify facts and firsthand claims
          yourself.
        </p>
        <div className={css.top}>
          <strong>Start with {weakest.label.toLowerCase()}</strong>
          <p>{weakest.advice}</p>
          <button
            className="secondary small"
            onClick={() => focus(weakest.line)}
          >
            Edit {name(weakest.line).toLowerCase()} →
          </button>
        </div>
        <div className={css.grid}>
          {jobs.map((j) => (
            <div className={css.cell} key={j.label}>
              <strong>{j.label}</strong>
              <span>{j.score}</span>
              <progress max="100" value={j.score} aria-label={j.label} />
              <small>{j.missing.join(" · ") || "Checks passed"}</small>
            </div>
          ))}
        </div>
        {flags.map((flag, i) => (
          <p key={i}>
            <strong>{name(flag.line)} · </strong>
            {flag.advice}
          </p>
        ))}
        <details>
          <summary>Protect wording · {keep.length} selected</summary>
          <p>
            Preserve selected lines when applying suggestions here or a Claude
            rewrite in Refine copy.
          </p>
          {lines.map((s, i) => (
            <label key={i} className="check">
              <input
                type="checkbox"
                checked={keep.includes(i)}
                onChange={(e) =>
                  onKeep(
                    e.target.checked
                      ? [...keep, i]
                      : keep.filter((n) => i !== n),
                  )
                }
              />
              {name(i)} · {s.slice(0, 66)}
            </label>
          ))}
        </details>
        <div className="actions-inline">
          <button
            type="button"
            disabled={locked}
            onClick={() => show(!preview)}
          >
            {preview ? "Close suggestions" : "Make it stronger"}
          </button>
          <small>Free · review before applying</small>
        </div>
        {revision && (
          <div className="inset fields">
            {revision.changes.length ? (
              <>
                <strong>
                  {revision.before} → {revision.score} / 100
                </strong>
                {revision.changes.map(({ i, text }) => (
                  <div key={i}>
                    <strong>{name(i)}</strong>
                    <p>
                      <del>{lines[i]}</del>
                    </p>
                    <p>{text}</p>
                  </div>
                ))}
                <button
                  disabled={locked}
                  onClick={() => {
                    apply(revision.next);
                    show(false);
                  }}
                >
                  Apply suggested edits
                </button>
              </>
            ) : (
              <p>
                No automatic edit improved this draft safely. {weakest.advice}
              </p>
            )}
            <button
              className="secondary small"
              onClick={() => document.getElementById("edit-assistant")?.click()}
            >
              Explore a different rewrite
            </button>
          </div>
        )}
        {teachAt && (
          <details>
            <summary>Teach this profile</summary>
            <p>
              Managers share these ratings. We save the draft ID, version,
              rating and style traits. Three or more consistent votes can guide
              new Claude drafts when Brand Brain sharing and learning from edits
              are on.
            </p>
            {dirty && <p>Save changes first.</p>}
            <fieldset className="fields" disabled={saving || locked || dirty}>
              {!draft.avatarId ? (
                <div className="actions-inline">
                  {choices.map((v) => (
                    <button
                      type="button"
                      className="secondary small"
                      key={v}
                      onClick={() => vote(v)}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              ) : (
                <p>Ratings are off for customer-specific drafts.</p>
              )}
              <label>
                Phrase to block
                <input
                  value={phrase}
                  onChange={(e) => write(e.target.value)}
                  maxLength={80}
                />
              </label>
              <button
                className="secondary small"
                disabled={!phrase.trim()}
                onClick={() => vote("Never use this phrase")}
              >
                Never use this phrase
              </button>
              <div className="actions-inline">
                <button
                  className="secondary small"
                  onClick={() => vote("Forget this rating")}
                >
                  Forget this rating
                </button>
                <button
                  className="secondary small"
                  onClick={() => vote("Clear profile ratings")}
                >
                  Clear profile ratings
                </button>
                <Link className="blue" href="/director#brain">
                  See learned preferences →
                </Link>
              </div>
            </fieldset>
            <p role="status">{message}</p>
          </details>
        )}
      </div>
    </details>
  );
}
