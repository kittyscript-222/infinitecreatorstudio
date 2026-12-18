"use client";
import { Briefing, VoiceCheck } from "../briefing";
import { reportFailure } from "@/lib/failures";
import { useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import type { Draft } from "@/lib/ai/model";
import { costs } from "@/lib/credits";
import { writeVariation } from "./create";

type Copy = Pick<Draft, "lines" | "caption">;
export default function WritingAssistant({
  userId,
  advice,
  protectedLines,
  member,
  workspace,
  id,
  draft,
  version,
  account,
  ai,
  apply,
  locked,
}: {
  userId: string;
  advice: string;
  protectedLines: number[];
  member: boolean;
  workspace: string;
  id: string;
  draft: Draft;
  version: number;
  account?: string;
  ai: boolean;
  locked: boolean;
  apply: (next: Copy) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, select] = useState(0),
    [instruction, write] = useState(""),
    [busy, wait] = useState(false),
    [message, say] = useState(""),
    [preview, show] = useState<Copy>(),
    [retry, key] = useState("");
  const [kept, keep] = useState<number[]>([]);
  function toggle(i: number) {
    keep((prev) =>
      prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i],
    );
  }
  const hooks = Array.from(
    new Set(
      draft.variants.filter(
        (v) => v !== draft.lines[0] && v.trim().split(/\s+/).length <= 11,
      ),
    ),
  );
  const next = hooks[index % hooks.length];
  const copy =
    preview ??
    (next
      ? {
          lines: [next, ...draft.lines.slice(1)],
          caption: draft.caption.replace(draft.lines[0], () => next),
        }
      : undefined);
  async function rewrite() {
    const token = retry || crypto.randomUUID();
    wait(true);
    say("");
    key(token);
    try {
      const r = await writeVariation(
        workspace,
        token,
        account,
        id,
        version,
        instruction,
      );
      if ("error" in r) {
        say(r.error ?? "Could not load the variation.");
        if (!("pending" in r && r.pending)) key("");
      } else {
        keep(protectedLines);
        show(r);
        key("");
      }
    } catch (failure) {
      reportFailure("writing.revise", failure);
      say("Check your connection and retry the same request.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        id="edit-assistant"
        className="secondary small"
        onClick={() => dialog.current?.showModal()}
      >
        <Sparkles size={15} />
        Refine copy
      </button>
      <dialog
        ref={dialog}
        aria-label="Writing assistant"
        onClose={() => show(undefined)}
        className="studio-dialog"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="fields">
          <div className="row">
            <h2>Refine this {draft.kind}</h2>
            <button
              className="secondary small"
              disabled={busy}
              aria-label="Close writing assistant"
              onClick={() => dialog.current?.close()}
            >
              <X size={16} />
            </button>
          </div>
          <details>
            <summary>Ask about your workspace</summary>
            <Briefing
              userId={userId}
              key={JSON.stringify([userId, workspace, account])}
              member={member}
              workspace={workspace}
              account={account}
            />
          </details>
          {draft.brandId === account ? (
            <VoiceCheck workspace={workspace} account={account} draft={draft} />
          ) : (
            <p>
              Switch to this draft’s profile for its voice and reader check.
            </p>
          )}
          <section className="inset fields">
            <span className="eyebrow">Current opening</span>
            {draft.lines[0]}
            {!preview && hooks.length > 1 && (
              <label>
                Compare openings
                <select
                  value={index % hooks.length}
                  onChange={(e) => select(Number(e.target.value))}
                >
                  {hooks.map((hook, i) => (
                    <option key={hook} value={i}>
                      {hook}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!copy && (
              <p>
                All suggested openings match your current copy or exceed eleven
                words. Try a shorter first line.
              </p>
            )}
            {copy && (
              <>
                <span className="eyebrow blue">
                  {preview ? "Claude’s variation" : "Alternative opening"}
                </span>
                {!preview && <strong>{copy.lines[0]}</strong>}
                {preview && (
                  <>
                    {copy.lines.length === draft.lines.length ? (
                      <fieldset className="fields" disabled={busy}>
                        <legend>Choose which edits to keep</legend>
                        {[...copy.lines, copy.caption].map((line, i) => {
                          const original =
                            i === copy.lines.length
                              ? draft.caption
                              : draft.lines[i];
                          const label =
                            i === copy.lines.length
                              ? "Caption"
                              : (draft.kind === "carousel"
                                  ? "Slide "
                                  : "Line ") +
                                (i + 1);
                          return (
                            <div className="panel" key={i}>
                              <strong>{label}</strong>
                              <p className="whitespace-pre-wrap">
                                {kept.includes(i) ? original : line}
                              </p>
                              {line !== original && (
                                <>
                                  <label className="check">
                                    <input
                                      type="checkbox"
                                      disabled={protectedLines.includes(i)}
                                      checked={kept.includes(i)}
                                      onChange={() => toggle(i)}
                                    />
                                    Keep original {label.toLowerCase()}
                                  </label>
                                  <details>
                                    <summary>
                                      Compare{" "}
                                      {kept.includes(i)
                                        ? "suggestion"
                                        : "original"}
                                    </summary>
                                    <p className="whitespace-pre-wrap">
                                      {kept.includes(i) ? line : original}
                                    </p>
                                  </details>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </fieldset>
                    ) : (
                      <>
                        <p>
                          Line counts differ. Applying replaces the entire text.
                        </p>
                        {copy.lines.map((line, i) => (
                          <p key={i}>{line}</p>
                        ))}
                        <p>{copy.caption}</p>
                      </>
                    )}
                  </>
                )}
                <div className="actions-inline">
                  <button
                    disabled={
                      busy ||
                      !!(
                        protectedLines.length &&
                        copy.lines.length !== draft.lines.length
                      ) ||
                      (!preview && protectedLines.includes(0))
                    }
                    onClick={() => {
                      apply(
                        copy.lines.length === draft.lines.length
                          ? {
                              lines: copy.lines.map((line, i) =>
                                protectedLines.includes(i) ||
                                (preview && kept.includes(i))
                                  ? draft.lines[i]
                                  : line,
                              ),
                              caption:
                                protectedLines.includes(copy.lines.length) ||
                                (preview && kept.includes(copy.lines.length))
                                  ? draft.caption
                                  : copy.caption,
                            }
                          : copy,
                      );
                      dialog.current?.close();
                      show(undefined);
                      select(0);
                    }}
                  >
                    Apply
                  </button>
                  {preview ? (
                    <button
                      className="secondary"
                      onClick={() => show(undefined)}
                    >
                      Back to hooks
                    </button>
                  ) : (
                    hooks.length > 1 && (
                      <button
                        className="secondary"
                        onClick={() => select(index + 1)}
                      >
                        Try another hook
                      </button>
                    )
                  )}
                </div>
              </>
            )}
          </section>
          {protectedLines.length > 0 && (
            <small>
              Protected wording stays in place. Unprotect the opening in
              Editorial review to swap hooks. A rewrite must have the same
              number of lines.
            </small>
          )}
          {ai && (
            <>
              <button
                className="secondary small"
                type="button"
                disabled={busy || !!retry}
                onClick={() =>
                  write(
                    [
                      advice,
                      "Revise only the weak sections. Keep facts, voice and the same line count.",
                      protectedLines.length
                        ? "Preserve these numbered lines verbatim (caption last): " +
                          protectedLines.map((n) => n + 1).join(", ")
                        : "",
                    ].join(" "),
                  )
                }
              >
                Use editorial recommendation
              </button>
              <label>
                What should Claude change?
                <textarea
                  disabled={busy || !!retry}
                  rows={3}
                  value={instruction}
                  onChange={(e) => write(e.target.value)}
                  maxLength={500}
                  placeholder="Open with the example. Make the ending warmer."
                />
              </label>
              <p className="hint">
                {locked
                  ? "Save your edits and select the draft’s original account first."
                  : "Claude receives the saved copy, your request and brand context. Each variation is saved separately in My content."}
              </p>
              <button
                disabled={locked || busy || instruction.trim().length < 2}
                onClick={rewrite}
              >
                {busy
                  ? "Writing…"
                  : retry
                    ? "Retry request"
                    : (preview ? "Try again" : "Preview rewrite") +
                      " · " +
                      costs[draft.kind] +
                      " credits"}
              </button>
            </>
          )}
          {message && <span role="alert">{message}</span>}
        </div>
      </dialog>
    </>
  );
}
