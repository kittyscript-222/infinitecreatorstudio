"use client";
import { useState, useRef, useEffect } from "react";
import { scanLevels } from "@/lib/moment-scan";
import { referencePresets } from "@/lib/reel-style";
import {
  shotSignature,
  textBand,
  consistentBand,
  finishes,
  reference,
  quietShare,
  blendReferences,
  signatureSettings,
  type ReferenceSample,
} from "@/lib/style-lab";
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
    canvas.width = 160;
    canvas.height = Math.min(
      288,
      Math.max(90, Math.round((160 * video.videoHeight) / video.videoWidth)),
    );
    const zones: ReturnType<typeof textBand>[] = [];
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas unavailable");
    const frames: Uint8Array[] = [];
    for (let t = 0.25; t < Math.min(20, video.duration); t += 0.5) {
      await wait("seeked", () => {
        video.currentTime = t;
      });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const frame = new Uint8Array(pixels.length / 4);
      for (let j = 0; j < frame.length; j++)
        frame[j] =
          pixels[4 * j] * 0.2126 +
          pixels[4 * j + 1] * 0.7152 +
          pixels[4 * j + 2] * 0.0722;
      zones.push(textBand(frame, canvas.width));
      frames.push(frame);
    }
    const seconds = Math.min(20, video.duration);
    const levels = await scanLevels(
      { file, duration: seconds },
      signal,
      () => {},
    ).catch(() => undefined);
    signal.throwIfAborted();
    return {
      ...reference(frames),
      zone: consistentBand(zones),
      signature: shotSignature(
        frames,
        canvas.width,
        seconds,
        consistentBand(zones),
      ),
      seconds,
      opening: reference(frames.slice(0, 6)).changes,
      quiet: levels ? quietShare(levels) : undefined,
    };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

export default function StyleLab({
  adjust,
  storageKey,
}: {
  storageKey: string;
  adjust: (s: Partial<Settings>) => void;
}) {
  const [samples, set] = useState<(ReferenceSample & { label: string })[]>([]);
  const [color, setColor] = useState(-1);
  const [pace, setPace] = useState(-1);
  const [name, setName] = useState("");
  const [zone, setZone] = useState<Settings["captionZone"]>();
  const [caption, captionMode] = useState("");
  const [voice, voiceMode] = useState("");
  const [presets, show] = useState<ReturnType<typeof referencePresets.parse>>(
    [],
  );
  const [match, setMatch] = useState(false);
  const observed = signatureSettings(samples);
  const suggested = samples.length
    ? {
        ...blendReferences(samples, color, pace),
        ...(match ? observed : {}),
        ...(zone ? { captionZone: zone } : {}),
        ...(caption ? { highlight: caption === "highlight" } : {}),
        ...(voice ? { voiceBalance: voice === "level" } : {}),
      }
    : null;
  function read(key: string) {
    return referencePresets.parse(
      JSON.parse(localStorage.getItem(key) ?? "[]"),
    );
  }
  useEffect(() => {
    try {
      show(read(storageKey));
    } catch (error) {
      reportFailure("video.style", error);
      say("Saved mixes could not be read on this device.");
    }
  }, [storageKey]);
  function store(label: string, remove = false) {
    try {
      const saved = read(storageKey);
      if (
        !remove &&
        saved.some((p) => p.name === label) &&
        !window.confirm("Replace this mix?")
      )
        return;
      const next = saved.filter((p) => p.name !== label);
      if (!remove && suggested) {
        if (next.length >= 8)
          return say("Remove an older mix first. You can save up to eight.");
        next.unshift({ name: label, settings: suggested });
      }
      localStorage.setItem(
        storageKey,
        JSON.stringify(referencePresets.parse(next)),
      );
      show(next);
      if (!remove) setName("");
      say(remove ? "Mix removed." : "Mix saved on this device.");
    } catch (error) {
      reportFailure("video.style", error);
      say("Unable to update local mixes. Check your browser storage.");
    }
  }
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
        <h3>Reference mixes</h3>
        <p className="hint">
          Pick up to six videos. Studio samples light, scene changes and quiet
          intervals in the first 20 seconds of each on this device. Camera
          movement can look like a cut. Only the mix name and settings are
          saved.
        </p>
        {presets.map((p) => (
          <div key={p.name} className="actions-inline">
            <button
              type="button"
              className="secondary small"
              onClick={() => apply(p.name, p.settings)}
            >
              Apply {p.name}
            </button>
            <button
              type="button"
              className="secondary small"
              aria-label={"Remove mix " + p.name}
              onClick={() => {
                if (window.confirm("Remove this mix?")) store(p.name, true);
              }}
            >
              Remove
            </button>
          </div>
        ))}
        <label>
          Match a reference video
          <input
            type="file"
            accept="video/*"
            multiple
            disabled={busy}
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (!files.length) return;
              if (files.length > 6)
                return say("Choose up to six reference videos together.");
              const job = new AbortController();
              current.current = job;
              scan(true);
              const usable = [];
              try {
                for (const [i, file] of files.entries()) {
                  say("Sampling " + (i + 1) + " of " + files.length + "…");
                  try {
                    const result = await sample(file, job.signal);
                    usable.push({ ...result, label: file.name });
                  } catch (error) {
                    if (!job.signal.aborted)
                      reportFailure("reel.reference", error);
                  }
                  if (job.signal.aborted) return;
                }
                if (usable.length) {
                  set(usable);
                  setZone(undefined);
                  setColor(-1);
                  setPace(-1);
                }
                say(
                  !usable.length
                    ? "Couldn’t read the sample. Try an MP4 at least two seconds long."
                    : usable.length < files.length
                      ? "Used " +
                        usable.length +
                        " readable videos. Check the list before applying."
                      : "Samples ready.",
                );
              } finally {
                if (current.current === job) {
                  current.current = null;
                  scan(false);
                }
              }
            }}
          />
        </label>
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
        {!busy && suggested && (
          <>
            {samples.map((r, i) => (
              <div
                className="inset"
                key={i}
                style={{ overflowWrap: "anywhere" }}
              >
                <strong>
                  {i + 1} · {r.label}
                </strong>
                <p>
                  Brightness {r.light}/255 · {r.changes} large changes in{" "}
                  {r.seconds.toFixed(1)}s · {r.opening} in the opening{" "}
                  {Math.min(3, r.seconds).toFixed(1)}s
                </p>
                <small>
                  {r.quiet === undefined
                    ? "No usable audio measurement"
                    : r.quiet + "% quiet intervals"}
                </small>
                {r.signature && (
                  <>
                    <p>
                      Estimated {r.signature.secondsPerShot.toFixed(1)}s per
                      shot · {r.signature.zooms} possible zooms ·{" "}
                      {r.signature.ramps} gradual light shifts
                      {r.zone
                        ? " · " + r.signature.typeChanges + " text area changes"
                        : ""}
                    </p>
                    <small>
                      Sampled twice per second. Camera movement can look like a
                      cut.
                    </small>
                    {r.zone && r.signature.typeChanges >= 2 && (
                      <button
                        type="button"
                        className="secondary small"
                        onClick={() => {
                          setZone(r.zone);
                          captionMode("highlight");
                        }}
                      >
                        Try moving captions
                      </button>
                    )}
                  </>
                )}
                {r.zone && (
                  <button
                    type="button"
                    className="secondary small"
                    onClick={() => setZone(r.zone)}
                  >
                    Try {r.zone} captions · text position estimate
                  </button>
                )}
              </div>
            ))}
            {samples.length > 1 && (
              <div className="pair">
                {["Color", "Pacing"].map((label, i) => (
                  <label key={label}>
                    {label} reference
                    <select
                      value={i ? pace : color}
                      onChange={(e) =>
                        (i ? setPace : setColor)(Number(e.target.value))
                      }
                    >
                      <option value="-1">Blend all · median</option>
                      {samples.map((s, j) => (
                        <option key={j} value={j}>
                          {j + 1} · {s.label.slice(0, 24)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            <div className="pair">
              <label>
                Captions
                <select
                  value={caption}
                  onChange={(e) => captionMode(e.target.value)}
                >
                  <option value="">
                    {match && observed.highlight
                      ? "Match reference"
                      : "Keep current"}
                  </option>
                  <option value="highlight">Highlight words</option>
                  <option value="plain">Plain</option>
                </select>
              </label>
              <label>
                Dialogue
                <select
                  value={voice}
                  onChange={(e) => voiceMode(e.target.value)}
                >
                  <option value="">Keep current</option>
                  <option value="level">Level voice</option>
                  <option value="original">Original volume</option>
                </select>
              </label>
            </div>
            {Object.keys(observed).length > 0 && (
              <label>
                <input
                  type="checkbox"
                  checked={match}
                  onChange={(e) => setMatch(e.currentTarget.checked)}
                />{" "}
                Match recurring details ·{" "}
                {[
                  observed.captionZone && observed.captionZone + " captions",
                  observed.highlight && "highlight words",
                  observed.transition && "soft fades",
                  observed.editorial && "natural pacing",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                <small>
                  Estimated from sampled frames and pauses. Your caption choices
                  take priority.
                </small>
              </label>
            )}
            <label>
              Mix caption placement
              <select
                value={zone ?? ""}
                onChange={(e) =>
                  setZone(
                    (e.target.value || undefined) as Settings["captionZone"],
                  )
                }
              >
                <option value="">
                  {match && observed.captionZone
                    ? "Match reference"
                    : "Keep current"}
                </option>
                <option value="lower">Lower third</option>
                <option value="middle">Center</option>
                <option value="upper">Upper third</option>
              </select>
            </label>
            <strong>
              {suggested.grade} grade · {suggested.speed}× speed ·{" "}
              {suggested.transition} transitions ·{" "}
              {suggested.preservePauses ? "keep pauses" : "trim silence"}
            </strong>
            <button
              type="button"
              onClick={() => apply("Reference settings", suggested)}
            >
              Apply reference settings
            </button>
            <label>
              Mix name
              <input
                maxLength={40}
                placeholder="Studio interviews"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="secondary"
              disabled={!name.trim()}
              onClick={() => store(name.trim())}
            >
              Save mix on this device
            </button>
            <button
              type="button"
              className="secondary small"
              onClick={() => {
                set([]);
                setName("");
                say("Samples cleared.");
              }}
            >
              Clear samples
            </button>
          </>
        )}
        <span role="status">{note}</span>
      </div>
    </details>
  );
}
