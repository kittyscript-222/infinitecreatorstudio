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
                <strong>{copy.lines[0]}</strong>
                {preview && (
                  <>
                    {copy.lines.slice(1).map((line, i) => (
                      <div key={i}>
                        {i + 2}. {line}
                      </div>
                    ))}
                    <p>{copy.caption}</p>
                  </>
                )}
                <div className="actions-inline">
                  <button
                    disabled={busy}
                    onClick={() => {
                      apply(copy);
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
          {ai && (
            <>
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
