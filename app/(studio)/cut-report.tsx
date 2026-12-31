"use client";
import { canvasTypeface, prepareTypeface } from "@/lib/typefaces";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { CutReport } from "@/lib/cut-check";
import { download } from "@/lib/render";
import { reportFailure } from "@/lib/failures";
import { readableInk } from "@/lib/cut-check";
import { Clock3, Download, ScanLine } from "lucide-react";
import css from "./cut-report.module.css";

const stamp = (n: number) =>
  Math.floor(Math.round(n * 10) / 600) +
  ":" +
  ((Math.round(n * 10) % 600) / 10).toFixed(1).padStart(4, "0");

export default function CutReview({
  report,
  player,
  title,
  palette,
  fonts,
  still,
}: {
  report: CutReport;
  player: RefObject<HTMLVideoElement | null>;
  title: string;
  palette: string[];
  fonts: string;
  still?: Blob;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [heading, setHeading] = useState(title.slice(0, 82));
  const [custom, choose] = useState(false);
  const [error, fail] = useState("");
  const [note, write] = useState("");
  const [notes, save] = useState<{ at: number; message: string }[]>([]);
  const [open, expand] = useState(false);
  const [frame, select] = useState(0);
  const [painted, done] = useState("");
  const [layout, place] = useState("top");
  const selection = JSON.stringify([frame, custom, layout, heading]);
  function seek(at: number) {
    const v = player.current;
    if (!v) return;
    v.pause();
    v.currentTime = at;
    v.scrollIntoView({ block: "nearest" });
  }
  const draw = useRef<HTMLCanvasElement | null>(null);
  const fallback = "Wait for the video frame to load, then select it again.";
  function capture() {
    const video = player.current;
    if (!video || video.readyState < 2 || video.seeking) {
      fail(fallback);
      return;
    }
    video.pause();
    const buffer = document.createElement("canvas");
    buffer.width = video.videoWidth;
    buffer.height = video.videoHeight;
    const c = buffer.getContext("2d");
    if (!c) {
      fail("Cover preview unavailable on this device.");
      return;
    }
    c.drawImage(video, 0, 0);
    draw.current = buffer;
    choose(true);
    select((f) => f + 1);
    fail("");
  }
  useEffect(() => {
    if (!open) return;
    let gone = false;
    async function paint() {
      const el = canvas.current;
      if (!el) return;
      const image = custom
        ? draw.current
        : still
          ? await createImageBitmap(still)
          : null;
      if (!image) return;
      try {
        if (gone) return;
        el.width = image.width;
        el.height = image.height;
        const c = el.getContext("2d");
        if (!c) throw Error("Missing 2D canvas");
        const w = el.width,
          h = el.height;
        c.drawImage(image, 0, 0);
        if (!heading.trim()) {
          done(selection);
          return;
        }
        const size = Math.min(w * 0.075, h * 0.078);
        const fallback =
          "bold " +
          size +
          "px " +
          (fonts === "Mono"
            ? "monospace"
            : fonts === "Serif"
              ? "serif"
              : "sans-serif");
        await prepareTypeface(fonts);
        if (gone) return;
        c.font = canvasTypeface(fonts, size, fallback);
        const lines: string[] = [];
        for (const token of heading.trim().split(/\s+/)) {
          const next = lines.at(-1) + " " + token;
          if (
            !lines.length ||
            (lines.length < 4 && c.measureText(next).width > w * 0.75)
          )
            lines.push(token);
          else lines[lines.length - 1] = next;
        }
        const box = size * (lines.length * 1.14 + 0.75);
        const y = layout === "top" ? h * 0.13 : h * 0.82 - box;
        c.fillStyle = palette[1];
        c.fillRect(w * 0.07, y, w * 0.84, box);
        c.fillStyle = palette[2];
        c.fillRect(w * 0.07, y, w * 0.012, box);
        c.fillStyle = readableInk(palette[1], palette[0]);
        lines.forEach((line, i) =>
          c.fillText(line, w * 0.115, y + size * (1.17 + i * 1.14), w * 0.75),
        );
        done(selection);
      } finally {
        if (!custom && "close" in image) image.close();
      }
    }
    void paint().catch((e) => {
      if (!gone) {
        reportFailure("video.render", e);
        fail("Could not build a cover. Select a frame from the player.");
      }
    });
    return () => {
      gone = true;
    };
  }, [frame, open, custom, fonts, heading, palette, still, layout, selection]);
  return (
    <div className={css.panel}>
      <div className="row">
        <strong>
          <ScanLine size={16} /> Edit check
        </strong>
        <span>
          {report.cuts} cuts · {report.words} timed words ·{" "}
          {report.peak === null ? "Silent" : "Peak " + report.peak + " dBFS"}
        </span>
      </div>
      <small>
        {report.issues.length
          ? "Select a time to review the edited video."
          : "No automatic flags. Watch the opening and ending before posting."}
      </small>
      {report.issues.map((i) => (
        <button
          type="button"
          key={i.message}
          className={css.jump}
          onClick={() => seek(i.at)}
        >
          <b>{stamp(i.at)}</b>
          {i.message}
        </button>
      ))}
      <details
        onToggle={(e) => {
          expand(e.currentTarget.open);
          if (e.currentTarget.open && !still && !draw.current) capture();
        }}
      >
        <summary>Design a cover</summary>
        <div className={css.cover}>
          <canvas ref={canvas} aria-label="Cover preview" />
          <div className="fields">
            <small>
              Use the suggested still or pause the player on your favorite
              frame. For a full-size cover, render HD first.
            </small>
            <label>
              Cover headline
              <input
                maxLength={82}
                value={heading}
                onChange={(e) => setHeading(e.target.value)}
              />
            </label>
            <label>
              Placement
              <select value={layout} onChange={(e) => place(e.target.value)}>
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
              </select>
            </label>
            <div className="actions-inline">
              <button
                type="button"
                className="secondary small"
                onClick={capture}
              >
                Use paused frame
              </button>
              {still && custom && (
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => {
                    choose(false);
                    fail("");
                  }}
                >
                  Suggested still
                </button>
              )}
              <button
                type="button"
                className="small"
                disabled={
                  !!error || painted !== selection || (!still && !custom)
                }
                onClick={() =>
                  canvas.current?.toBlob((blob) =>
                    blob
                      ? download(blob, "reel-cover.png")
                      : fail("Could not export the cover."),
                  )
                }
              >
                <Download size={14} /> Save PNG
              </button>
            </div>
            {error && <small role="alert">{error}</small>}
          </div>
        </div>
      </details>
      <details>
        <summary>
          Review notes {notes.length > 0 ? "· " + notes.length : ""}
        </summary>
        <p className="hint">
          Pause the edit where a change is needed. Download notes before
          rendering again. They stay in this tab.
        </p>
        <label>
          Note for this frame
          <input
            maxLength={500}
            value={note}
            onChange={(e) => write(e.target.value)}
            placeholder="Hold this shot a little longer"
          />
        </label>
        <div className="actions-inline">
          <button
            type="button"
            className="secondary small"
            disabled={!note.trim()}
            onClick={() => {
              const v = player.current;
              if (!v) return;
              v.pause();
              save(
                [...notes, { at: v.currentTime, message: note.trim() }].sort(
                  (a, b) => a.at - b.at,
                ),
              );
              write("");
            }}
          >
            <Clock3 size={14} /> Add at playhead
          </button>
          {!!notes.length && (
            <button
              type="button"
              className="small"
              onClick={() =>
                download(
                  new Blob(
                    [
                      title +
                        "\n\n" +
                        notes
                          .map((n) => stamp(n.at) + "  " + n.message)
                          .join("\n"),
                    ],
                    { type: "text/plain;charset=utf-8" },
                  ),
                  "edit-notes.txt",
                )
              }
            >
              Download notes
            </button>
          )}
        </div>
        {notes.map((n, i) => (
          <div className={css.note} key={i}>
            <button
              type="button"
              className={css.jump}
              onClick={() => seek(n.at)}
            >
              <b>{stamp(n.at)}</b>
              {n.message}
            </button>
            <button
              type="button"
              className="secondary small"
              onClick={() => save(notes.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </div>
        ))}
      </details>
    </div>
  );
}
