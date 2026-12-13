import { useState } from "react";
import type { Word } from "@/lib/edit";
import { captionMatches, replaceCaptions } from "@/lib/caption-search";

export function CaptionSearch({
  words,
  fillers,
  selected,
  select,
  apply,
}: {
  words: Word[];
  fillers: boolean;
  selected: number;
  select: (index: number) => void;
  apply: (words: Word[]) => void;
}) {
  const [query, find] = useState("");
  const [replacement, replace] = useState("");
  const [last, remember] = useState<{
    before: Word[];
    after: Word[];
    count: number;
  }>();
  const matches = captionMatches(words, query);
  const indices = [...matches.keys()];
  const next = replaceCaptions(words, matches, replacement, fillers);
  const canUndo = last && last.after === words;
  const current = indices.indexOf(selected);
  function jump() {
    const index = indices.find((i) => i > selected) ?? indices[0];
    if (index !== undefined) select(index);
  }
  return (
    <details>
      <summary>Find and replace captions</summary>
      <p className="hint">
        Search one timed word at a time, ignoring case. Replacements include
        crossed-out words and preserve the current cuts and timing.
      </p>
      <div className="caption-timing">
        <label>
          Find word
          <input
            type="search"
            maxLength={100}
            value={query}
            onChange={(e) => find(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                jump();
              }
            }}
          />
        </label>
        <label>
          Replace with
          <input
            maxLength={100}
            value={replacement}
            onChange={(e) => replace(e.target.value)}
          />
        </label>
      </div>
      <p className="hint" role="status">
        {query.trim() &&
          (current < 0
            ? matches.size + (matches.size === 1 ? " match" : " matches")
            : "Match " + (current + 1) + " of " + matches.size)}
        {matches.size > 0 &&
          replacement.trim() &&
          !next &&
          " Shorten the replacement to fit 100 characters including punctuation."}
        {canUndo &&
          " Updated " + last.count + (last.count === 1 ? " word." : " words.")}
      </p>
      <div className="row">
        <button
          type="button"
          className="secondary"
          disabled={!matches.size}
          onClick={jump}
        >
          Next match
        </button>
        <button
          type="button"
          disabled={
            !next || !indices.some((i) => words[i].word !== next[i].word)
          }
          onClick={() => {
            if (!next) return;
            remember({
              before: words,
              after: next,
              count: indices.filter((i) => words[i].word !== next[i].word)
                .length,
            });
            apply(next);
          }}
        >
          Replace all
        </button>
        {canUndo && (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              apply(last.before);
              remember(undefined);
            }}
          >
            Undo replacement
          </button>
        )}
      </div>
    </details>
  );
}
