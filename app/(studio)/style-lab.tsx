"use client";
import { useState, useRef, useEffect } from "react";
import { finishes, reference } from "@/lib/style-lab";
import type { Settings } from "@/lib/edit";
import { reportFailure } from "@/lib/failures";

async function sample(file: File, signal: AbortSignal) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  const url = URL.createObjectURL(file);
  function wait(event: string, action: () => void) {
    return new Promise<void>((resolve, reject) => {
      function clear() {
        clearTimeout(timer);
        video.removeEventListener(event, ok);
        video.removeEventListener("error", fail);
        signal.removeEventListener("abort", fail);
      }
      function ok() {
        clear();
        resolve();
      }
      function fail() {
        clear();
        reject(new Error("Reference unavailable"));
      }
      const timer = setTimeout(fail, 10000);
      video.addEventListener(event, ok);
      video.addEventListener("error", fail);
      signal.addEventListener("abort", fail);
      if (signal.aborted) return fail();
      try {
        action();
      } catch {
        fail();
      }
    });
  }
  try {
    await wait("loadedmetadata", () => {
      video.src = url;
    });
    if (
      !Number.isFinite(video.duration) ||
      video.duration < 2 ||
      !video.videoWidth
    )
      throw new Error("Insufficient video");
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 18;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas unavailable");
    const frames: Uint8Array[] = [];
    for (let t = 0.25; t < Math.min(20, video.duration); t += 0.5) {
      await wait("seeked", () => {
        video.currentTime = t;
      });
      ctx.drawImage(video, 0, 0, 32, 18);
      const pixels = ctx.getImageData(0, 0, 32, 18).data;
      const frame = new Uint8Array(576);
      for (let j = 0; j < frame.length; j++)
        frame[j] =
          pixels[4 * j] * 0.2126 +
          pixels[4 * j + 1] * 0.7152 +
          pixels[4 * j + 2] * 0.0722;
      frames.push(frame);
    }
    return reference(frames);
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

export default function StyleLab({
  adjust,
}: {
  adjust: (s: Partial<Settings>) => void;
}) {
  const [result, set] = useState<ReturnType<typeof reference>>();
  const [note, say] = useState("");
  const [busy, scan] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  function apply(name: string, settings: Partial<Settings>) {
    adjust(settings);
    say(name + " applied. Preview the changes before exporting.");
  }
  return (
    <details className="panel">
      <summary>Editing presets and reference video</summary>
      <div className="fields">
        <p className="hint">
          Choose a starting look. This changes pacing, captions, voice balance
          and colour. Your footage and transcript stay in place.
        </p>
        <div className="actions-inline">
          {finishes.map((f) => (
            <button
              type="button"
              className="secondary small"
              key={f.name}
              onClick={() => apply(f.name, f.settings)}
            >
              {f.name}
            </button>
          ))}
        </div>
        <label>
          Match a reference video
          <input
            disabled={busy}
            type="file"
            accept="video/*"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const job = new AbortController();
              current.current = job;
              scan(true);
              set(undefined);
              say("Sampling frames…");
              try {
                const analysis = await sample(file, job.signal);
                if (!job.signal.aborted) {
                  set(analysis);
                  say("");
                }
              } catch (error) {
                if (!job.signal.aborted) {
                  reportFailure("reel.reference", error);
                  say(
                    "Couldn’t read that video. Try an MP4 at least two seconds long or use a preset.",
                  );
                }
              } finally {
                if (current.current === job) {
                  current.current = null;
                  scan(false);
                }
              }
            }}
          />
        </label>
        <small>
          Samples the first 20 seconds on this device. Nothing is uploaded.
          Motion and lighting changes can resemble cuts.
        </small>
        {busy && (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              current.current?.abort();
              say("Sampling cancelled.");
            }}
          >
            Cancel sampling
          </button>
        )}
        {result && (
          <>
            <p>
              Brightness {result.light}/255 · {result.changes} large changes
              across {result.intervals} half-second intervals
            </p>
            <small>
              Suggested grade · {result.settings.grade} ·{" "}
              {result.settings.speed}× speed · {result.settings.transition}{" "}
              transitions ·{" "}
              {result.settings.preservePauses
                ? "keep longer pauses"
                : "trim silence"}
            </small>
            <button
              type="button"
              onClick={() => apply("Reference settings", result.settings)}
            >
              Apply reference settings
            </button>
          </>
        )}
        <span role="status">{note}</span>
      </div>
    </details>
  );
}
