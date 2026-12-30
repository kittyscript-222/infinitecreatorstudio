"use client";
import { useState, useEffect, useRef, useMemo } from "react";
import type { Draft } from "@/lib/ai/model";
import { picture, draw } from "@/lib/render";
import { artPlan } from "@/lib/carousel-direction";
import { reportFailure } from "@/lib/failures";
import css from "../briefing.module.css";
export default function DeckDirection({
  draft,
  keep,
  story,
  disabled,
  apply,
  go,
}: {
  draft: Draft;
  keep: number[];
  story: boolean;
  disabled: boolean;
  apply: (d: Draft) => void;
  go: (i: number) => void;
}) {
  const [open, toggle] = useState(false),
    [prompt, type] = useState(
      "Luxury editorial magazine, more negative space, larger type",
    ),
    [metrics, measure] = useState<{ font: number; rows: number }[]>([]),
    [error, fail] = useState(false);
  const refs = useRef<(HTMLCanvasElement | null)[]>([]);
  const [restored, restore] = useState<string[]>([]);
  const locks = [
    ...keep,
    ...draft.lines.flatMap((s, i) =>
      restored.includes(i + "-" + s) ? [i] : [],
    ),
  ].join(",");
  const { next, roles, fewer, space, changes } = useMemo(
    () => artPlan(draft, prompt, locks ? locks.split(",").map(Number) : []),
    [draft, prompt, locks],
  );
  useEffect(() => {
    if (!open) return;
    let current = true;
    const id = setTimeout(() => {
      picture(next)
        .then((img) => {
          if (!current) return;
          measure(
            next.lines.map((_, i) =>
              draw(refs.current[i]!, next, i, img, story),
            ),
          );
          fail(false);
        })
        .catch((e) => {
          reportFailure("editor.preview", e);
          if (current) fail(true);
        });
    }, 150);
    return () => {
      clearTimeout(id);
      current = false;
    };
  }, [open, next, story]);
  return (
    <details className={css.box} onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Art direct the whole deck</summary>
      {open && (
        <div className={css.rows}>
          <label>
            Describe the look
            <input
              maxLength={240}
              value={prompt}
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <p>
            Try Studio mix, Notebook layout, Highlight layout, centered, larger
            type, negative space or a background hex color. “Trim 30%” cuts
            filler where possible and keeps your opening, closing and protected
            slides. These local rules preview a new layout for every slide.
          </p>
          <p>
            {next.style.fonts} · {next.style.alignment} ·{" "}
            {next.style.photo
              ? "Photo retained. Include “no photo” to use a solid color."
              : next.style.palette.join(" · ")}{" "}
            {fewer && (
              <span role="status">
                Removed {changes.removed} of {changes.before} words
                {changes.target !== undefined
                  ? " · Target " + changes.target + "%"
                  : ""}
                . Review the changes below. Facts and caveats take priority.
              </span>
            )}
          </p>
          {error && (
            <p role="alert">
              Couldn’t load this background. Try a solid background.
            </p>
          )}
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit,minmax(min(138px,100%),1fr))",
              gap: 12,
            }}
          >
            {roles.map((role, i) => {
              const m = metrics[i];
              return (
                <button
                  type="button"
                  className="secondary small"
                  key={i}
                  style={{
                    display: "grid",
                    alignContent: "start",
                    gap: 6,
                    padding: 6,
                    whiteSpace: "normal",
                  }}
                  onClick={() => {
                    go(i);
                    document.getElementById("draft-line-" + i)?.focus();
                  }}
                >
                  <canvas
                    style={{ width: "100%", borderRadius: 6 }}
                    ref={(el) => {
                      refs.current[i] = el;
                    }}
                    aria-hidden="true"
                  />
                  {i + 1} · {role}
                  {m && !error && (
                    <small>
                      {m.font < 46
                        ? "Small on mobile"
                        : m.rows > (space ? 5 : 7)
                          ? "Try fewer words"
                          : Math.round(m.font / 3) + "px at 360px"}
                    </small>
                  )}
                </button>
              );
            })}
          </div>
          {next.lines.map(
            (l, i) =>
              l !== draft.lines[i] && (
                <p key={i}>
                  Slide {i + 1} · <del>{draft.lines[i]}</del> → {l}{" "}
                  <button
                    type="button"
                    className="secondary small"
                    onClick={() =>
                      restore([...restored, i + "-" + draft.lines[i]])
                    }
                  >
                    Keep original
                  </button>
                </p>
              ),
          )}
          {fewer && restored.length > 0 && (
            <button
              type="button"
              className="secondary small"
              onClick={() => restore([])}
            >
              Reconsider original lines
            </button>
          )}
          <p>
            Pick a slide to edit its text. Applying the design replaces the
            slide layouts and keeps photo crops. Undo restores the previous
            deck.
          </p>
          <button
            type="button"
            className="primary"
            disabled={disabled || error || !prompt.trim()}
            onClick={(e) => {
              apply(next);
              e.currentTarget.closest("details")!.open = false;
            }}
          >
            Apply deck design
          </button>
        </div>
      )}
    </details>
  );
}
