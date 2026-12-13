"use client";
import { useEffect, useRef, useState } from "react";
import type { Word } from "@/lib/edit";
import type { parseRetakes } from "@/lib/retakes";

type Suggestion = ReturnType<typeof parseRetakes>[number];
export function RetakeReview({
  words,
  workspace,
  apply,
}: {
  words: Word[];
  workspace: string;
  apply: (next: Word[]) => void;
}) {
  const [cuts, show] = useState<Suggestion[]>([]);
  const [excluded, exclude] = useState<number[]>([]);
  const included = cuts.filter((c) => !excluded.includes(c.first));
  const [notice, tell] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function suggest() {
    if (request.current) return;
    const abort = new AbortController();
    request.current = abort;
    setBusy(true);
    tell("");
    show([]);
    exclude([]);
    try {
      const response = await fetch("/api/reels/retakes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Workspace": workspace,
        },
        body: JSON.stringify(words.map((w) => w.word)),
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(50000)]),
      });
      if (response.status === 429) {
        tell("Claude editing limit reached. Try again later.");
        return;
      }
      if (!response.ok) throw Error();
      const proposals: Suggestion[] = await response.json();
      const options = proposals.filter(({ first, last }) =>
        words.slice(first, last + 1).every((w) => !w.decision),
      );
      show(options);
      if (!options.length)
        tell("No new cuts suggested. Your edit is unchanged.");
    } catch {
      tell(
        abort.signal.aborted
          ? "Review cancelled."
          : "Claude couldn’t review this transcript. Your edit is unchanged.",
      );
    } finally {
      request.current = null;
      setBusy(false);
    }
  }
  function accept(ranges: Suggestion[]) {
    apply(
      words.map((w, i) =>
        ranges.some((c) => i >= c.first && i <= c.last)
          ? { ...w, decision: "cut" }
          : w,
      ),
    );
  }
  return (
    <div className="fields">
      <p className="hint">
        Review false starts, repeated takes and fillers. Only transcript text
        goes to Claude. Usage may incur charges. Your manual word choices stay
        in place.
      </p>
      {busy ? (
        <button
          type="button"
          className="secondary"
          onClick={() => request.current?.abort()}
        >
          Cancel review
        </button>
      ) : (
        <button type="button" className="secondary" onClick={suggest}>
          Review retakes with Claude
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
      {cuts.map((c) => (
        <label key={c.first}>
          <span>
            {words[c.first].start.toFixed(2)}–{words[c.last].end.toFixed(2)}s ·{" "}
            {c.reason}
          </span>
          <span style={{ overflowWrap: "anywhere" }}>
            “
            {words
              .slice(c.first, c.last + 1)
              .map((w) => w.word)
              .join(" ")}
            ”
          </span>
          <input
            type="checkbox"
            defaultChecked
            aria-label={"Include suggestion at word " + (c.first + 1)}
            onChange={(e) => {
              exclude(
                e.currentTarget.checked
                  ? excluded.filter((i) => i !== c.first)
                  : [...excluded, c.first],
              );
            }}
          />
        </label>
      ))}
      {!!cuts.length && (
        <div className="actions">
          <button
            type="button"
            disabled={!included.length}
            onClick={() => accept(included)}
          >
            Apply suggested cuts
          </button>
          <button type="button" className="secondary" onClick={() => show([])}>
            Dismiss suggestions
          </button>
        </div>
      )}
    </div>
  );
}
