"use client";
import { useState, useRef } from "react";
import { beats, check, editable, type Draft } from "@/lib/ai/model";
import { contrast } from "@/lib/design";
import {
  fitBeats,
  fromReading,
  paceReview,
  readableInk,
  replaceCopy,
  splitSlide,
  wordCount,
} from "@/lib/draft-polish";
import Reader from "./teleprompter/[id]/reader";
import css from "./sequence.module.css";

type Props = { draft: Draft; locked: boolean; apply: (d: Draft) => void };
export function Delivery({ draft: d, locked, apply }: Props) {
  const [pace, setPace] = useState(150);
  const [reading, read] = useState(false);
  const [take, record] = useState<{ script: string; ends: number[] }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const script = JSON.stringify(d.lines);
  const rows = paceReview(d, pace);
  const total = rows.reduce((n, b) => n + b.words, 0);
  const duration = Math.ceil((total * 60) / pace);
  const cuts = fitBeats(d.lines, d.duration);
  const same = cuts?.every((time, i) => time === beats(d)[i + 1].start);
  const attempt = take?.script === script ? take.ends : undefined;
  const timing = attempt && fromReading(attempt);
  return (
    <details className={css.assist}>
      <summary>
        Delivery · {total} words · ~{duration}s at {pace} wpm
      </summary>
      <div className="fields">
        <label>
          Speaking pace · {pace} words per minute
          <input
            type="range"
            min={90}
            max={210}
            step={5}
            value={pace}
            onChange={(e) => setPace(+e.target.value)}
          />
        </label>
        <p className="hint">
          {duration > d.duration
            ? "Trim about " +
              (total - Math.floor((d.duration * pace) / 60)) +
              " words or allow more time."
            : "The script fits at this pace overall."}{" "}
          Estimates use space-separated words. Check the beats aloud.
        </p>
        {rows.map((row, i) => (
          <div key={row.name} className={css.beat}>
            <button
              type="button"
              className="small secondary"
              onClick={() =>
                document.getElementById("draft-line-" + i)?.focus()
              }
            >
              {row.name}
            </button>
            <span>
              {row.seconds}s · {row.wpm} wpm{" "}
              {row.excess > 0 && <strong> · {row.excess} words over</strong>}
            </span>
          </div>
        ))}
        <button
          type="button"
          disabled={locked || !cuts || same}
          className="secondary small"
          onClick={() => apply({ ...d, cuts })}
        >
          Balance timing within {d.duration}s
        </button>
        <p className="hint">
          Or read all five beats and tap after each one. Only elapsed time is
          captured. Review rounded times before applying.
        </p>
        <button
          type="button"
          disabled={locked || !cuts}
          onClick={() => {
            read(true);
            dialog.current?.showModal();
          }}
        >
          Time my delivery
        </button>
        <dialog
          className={css.reader}
          aria-label="Time my delivery"
          ref={dialog}
          onClose={() => read(false)}
        >
          {reading && (
            <Reader
              duration={d.duration}
              segments={beats(d)}
              onTimed={(ends) => {
                record({ script, ends });
                dialog.current?.close();
              }}
              onBack={() => dialog.current?.close()}
            />
          )}
        </dialog>
        {attempt && (
          <div role="status" className="fields inset">
            <strong>Read-through · {attempt[4].toFixed(1)}s</strong>
            {timing ? (
              <>
                <span>Beat starts · 0s, {timing.cuts.join("s, ")}s</span>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    apply({ ...d, ...timing });
                    record(undefined);
                  }}
                >
                  Apply {timing.duration}s take
                </button>
              </>
            ) : (
              <span>
                Try again. Aim for 15–60 seconds and leave at least a second for
                each beat. Your timing is unchanged.
              </span>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

export function SlideReview({
  draft: d,
  locked,
  apply,
  select,
}: Props & { select: (n: number) => void }) {
  const ratio = contrast(d.style.palette);
  const dense = d.lines.flatMap((line, i) =>
    wordCount(line) > (i === 0 ? 11 : 27) ? [i] : [],
  );
  return (
    <details className={css.assist}>
      <summary>
        Slide readability ·{" "}
        {dense.length ? dense.length + " long" : "Length checked"} ·{" "}
        {d.style.photo ? "Photo" : ratio.toFixed(1) + ":1 contrast"}
      </summary>
      <div className="fields">
        <p className="hint">
          {d.style.photo
            ? "Check white lettering against each photo crop. Increase shading where the background is bright."
            : "Aim for at least 4.5:1 text contrast."}{" "}
          Keep the hook to 11 words. Review slides over 27 words.
        </p>
        {!d.style.photo && ratio < 4.5 && (
          <button
            type="button"
            className="secondary small"
            disabled={locked}
            onClick={() =>
              apply({
                ...d,
                style: {
                  ...d.style,
                  palette: [
                    d.style.palette[0],
                    readableInk(d.style.palette[0]),
                    d.style.palette[2],
                  ],
                },
              })
            }
          >
            Improve text contrast
          </button>
        )}
        {dense.map((i) => {
          const split = splitSlide(d, i);
          return (
            <div key={i} className="inset fields">
              <div className="row">
                <strong>
                  Slide {i + 1} · {wordCount(d.lines[i])} words
                </strong>
                <button
                  type="button"
                  className="small secondary"
                  onClick={() =>
                    document.getElementById("draft-line-" + i)?.focus()
                  }
                >
                  Edit text
                </button>
              </div>
              {split ? (
                <>
                  <p className={css.copy}>{split.lines[i]}</p>
                  <p className={css.copy}>{split.lines[i + 1]}</p>
                  <button
                    type="button"
                    className="small secondary"
                    disabled={locked}
                    onClick={() => {
                      apply(split);
                      select(i + 1);
                    }}
                  >
                    Split slide {i + 1} here
                  </button>
                </>
              ) : (
                <small>
                  Shorten this slide or make room in the ten-slide limit.
                </small>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
}

export function Replace({ draft: d, apply, locked }: Props) {
  const [find, seek] = useState(""),
    [value, write] = useState(""),
    [caption, include] = useState(true);
  const { next, count } = replaceCopy(d, find, value, caption);
  const issue = editable.safeParse(next).success
    ? check(next)
    : "Keep every line within 1–240 characters and the caption within 1–1,600.";
  return (
    <details className={css.assist}>
      <summary>Find and replace</summary>
      <div className="fields">
        <div className="pair">
          <label>
            Find exact text
            <input
              value={find}
              maxLength={240}
              onChange={(e) => seek(e.target.value)}
            />
          </label>
          <label>
            Replace with
            <input
              maxLength={240}
              value={value}
              onChange={(e) => write(e.target.value)}
            />
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={caption}
            onChange={(e) => include(e.target.checked)}
          />
          Include caption
        </label>
        {find.trim() && (
          <small role="status">
            {count} {count === 1 ? "match" : "matches"} · Case sensitive
            {!value ? " · Blank removes matching text" : ""}
          </small>
        )}
        {count > 0 && (
          <>
            <div className={css.changes}>
              {[...next.lines, next.caption].map((text, i) =>
                text === (d.lines[i] ?? d.caption) ? null : (
                  <p key={i} className={css.copy}>
                    <strong>
                      {i === d.lines.length
                        ? "Caption"
                        : (d.kind === "reel" ? "Beat " : "Slide ") + (i + 1)}
                    </strong>{" "}
                    · {text}
                  </p>
                ),
              )}
            </div>
            {issue && <small>{issue}</small>}
            <button
              type="button"
              disabled={locked || !!issue || find === value}
              onClick={() => {
                apply(next);
                seek("");
                write("");
              }}
            >
              {value ? "Replace" : "Remove"} {count}{" "}
              {count === 1 ? "match" : "matches"}
            </button>
          </>
        )}
      </div>
    </details>
  );
}

export function CompareVersion({
  draft: d,
  locked,
  apply,
  saved,
}: Props & { saved: Draft }) {
  const timing =
    d.kind === "reel" &&
    (d.duration !== saved.duration ||
      JSON.stringify(d.cuts ?? null) !== JSON.stringify(saved.cuts ?? null));
  const changed = saved.lines.flatMap((line, i) =>
    line === d.lines[i] ? [] : [i],
  );
  const caption = d.caption !== saved.caption;
  return (
    <details className={css.assist}>
      <summary>Compare copy{timing ? " and timing" : ""}</summary>
      <div className="fields">
        {saved.lines.length !== d.lines.length && (
          <small>
            Slide counts differ. Compare by position. Load the full version to
            restore its original sequence.
          </small>
        )}
        {changed.length === 0 &&
          !caption &&
          !timing &&
          d.lines.length === saved.lines.length && (
            <small>Copy and timing match.</small>
          )}
        {changed.map((i) => (
          <div key={i}>
            <strong>
              {d.kind === "reel" ? "Beat" : "Slide"} {i + 1}
            </strong>
            <p className={css.copy}>Saved · {saved.lines[i]}</p>
            {d.lines[i] !== undefined && (
              <>
                <p className={css.copy}>Current · {d.lines[i]}</p>
                <button
                  type="button"
                  className="secondary small"
                  disabled={locked}
                  onClick={() =>
                    apply({
                      ...d,
                      lines: d.lines.map((v, j) =>
                        j === i ? saved.lines[i] : v,
                      ),
                    })
                  }
                >
                  Restore text at {i + 1}
                </button>
              </>
            )}
          </div>
        ))}
        {caption && (
          <div>
            <p className={css.copy}>Saved caption · {saved.caption}</p>
            <p className={css.copy}>Current caption · {d.caption}</p>
            <button
              type="button"
              className="secondary small"
              disabled={locked}
              onClick={() => apply({ ...d, caption: saved.caption })}
            >
              Restore caption only
            </button>
          </div>
        )}
        {timing && (
          <div>
            <p className={css.copy}>
              Saved ·{" "}
              {beats(saved)
                .map((b) => b.end + "s")
                .join(" / ")}
            </p>
            <p className={css.copy}>
              Current ·{" "}
              {beats(d)
                .map((b) => b.end + "s")
                .join(" / ")}
            </p>
            <button
              type="button"
              className="secondary small"
              disabled={locked}
              onClick={() =>
                apply({
                  ...d,
                  duration: saved.duration,
                  cuts: saved.cuts ?? null,
                })
              }
            >
              Restore timing only
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
