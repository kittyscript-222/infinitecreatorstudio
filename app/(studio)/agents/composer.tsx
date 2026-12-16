"use client";
import { reportFailure } from "@/lib/failures";
import { useState } from "react";
export default function Composer({
  suggestion,
  write,
  canUseNotes,
  reply,
  practice,
  live,
  ai,
}: {
  suggestion: string;
  canUseNotes: boolean;
  write: (includeNotes: boolean) => Promise<{ text?: string; error?: string }>;
  reply: (f: FormData) => Promise<void>;
  practice: boolean;
  live: boolean;
  ai: boolean;
}) {
  const [useNotes, setUseNotes] = useState(false);
  const [body, set] = useState(suggestion),
    [error, say] = useState(""),
    [busy, wait] = useState(false);
  return (
    <form
      action={reply}
      className="fields"
      onSubmit={(e) => {
        if (
          !practice &&
          !confirm(
            "Send this reply to the selected Instagram conversation now?",
          )
        )
          e.preventDefault();
      }}
    >
      <label>
        Review reply
        <textarea
          value={body}
          rows={5}
          required
          name="body"
          maxLength={900}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {ai && (
        <>
          <p className="hint">
            AI drafting shares the last message, voice summary and offer
            instructions with Anthropic. Check the response before sending.
          </p>
          {canUseNotes && (
            <label>
              <input
                type="checkbox"
                checked={useNotes}
                onChange={(e) => setUseNotes(e.target.checked)}
                disabled={busy}
              />{" "}
              Include this account’s Brand Brain objection notes with the
              request to Anthropic
            </label>
          )}
          <button
            className="secondary"
            type="button"
            disabled={busy}
            onClick={async () => {
              wait(true);
              say("");
              try {
                const result = await write(canUseNotes && useNotes);
                if (result.text) set(result.text);
                else say(result.error || "No draft returned.");
              } catch (failure) {
                reportFailure("inbox.reply", failure);
                say("Refresh to check this conversation.");
              } finally {
                wait(false);
              }
            }}
          >
            Draft with AI · 1 credit
          </button>
        </>
      )}
      {error && <span role="alert">{error}</span>}
      <button disabled={busy || (!practice && !live)}>
        {practice
          ? "Simulate reply"
          : live
            ? "Approve and send"
            : "Live delivery off"}
      </button>
    </form>
  );
}
