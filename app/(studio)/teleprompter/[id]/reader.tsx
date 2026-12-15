"use client";
import { useState, useEffect, useRef } from "react";
import StudioHelp from "@/app/studio-help";
import Link from "next/link";
export default function Reader({
  id,
  help,
  onBack,
  onTimed,
  segments,
  duration,
}: {
  id?: string;
  help?: { workspace: string; userId: string; member: boolean };
  onBack?: () => void;
  onTimed?: (ends: number[]) => void;
  segments: { text: string; name: string; start: number; end: number }[];
  duration: number;
}) {
  const [playing, play] = useState(false),
    [time, seek] = useState(0),
    [mirror, flip] = useState(false),
    [speed, setSpeed] = useState(1),
    [size, setSize] = useState(46);
  const started = useRef<number | null>(null);
  const [ends, mark] = useState<number[]>([]);
  const [notice, explain] = useState("");
  function reset(message = "") {
    started.current = null;
    mark([]);
    play(false);
    seek(0);
    explain(message);
  }
  function advance() {
    if (!onTimed) return;
    const now = performance.now();
    if (started.current === null) {
      explain("");
      started.current = now;
      play(true);
      return;
    }
    const end = Math.round(now - started.current) / 1000;
    if (end >= 86400)
      return reset("This reading is too long. Start a new take.");
    if (end - (ends.at(-1) ?? 0) < 0.12) return;
    const next = [...ends, end];
    if (next.length === segments.length) {
      play(false);
      onTimed(next);
    } else mark(next);
  }
  const index = segments.findIndex((b) => b.end > time),
    current = onTimed
      ? ends.length
      : index === -1
        ? segments.length - 1
        : index;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now(),
        elapsed = (now - last) / 1000;
      last = now;
      if (started.current !== null) seek((now - started.current) / 1000);
      else seek((t) => Math.min(t + elapsed * speed, duration));
    }, 80);
    const pause = () => {
      if (!document.hidden) return;
      if (started.current !== null)
        reset("Timing stopped while the tab was hidden. Start a new take.");
      else play(false);
    };
    document.addEventListener("visibilitychange", pause);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", pause);
    };
  }, [playing, speed, duration]);
  useEffect(() => {
    if (started.current === null && time >= duration) play(false);
  }, [time, duration]);
  return (
    <section className="prompter" aria-label="Script reader">
      {help && !playing && <StudioHelp {...help} />}
      <div className="row">
        {onBack ? (
          <button className="secondary" onClick={onBack}>
            Back to writing
          </button>
        ) : (
          <>
            <Link href={"/reels/" + id}>← Back to script</Link>
            <h1 className="sr-only">Teleprompter</h1>
          </>
        )}
        <span>
          {onTimed
            ? time.toFixed(1)
            : Math.floor(time) + " / " + Math.ceil(duration)}{" "}
          s
        </span>
      </div>
      <div style={{ transform: mirror ? "scaleX(-1)" : undefined }}>
        <div className="eyebrow">
          {segments[current].name} · {current + 1} / {segments.length}
        </div>
        <div
          className="my-6"
          style={{ fontSize: "min(" + size + "px,9vw)", lineHeight: 1.24 }}
        >
          {segments[current].text}
        </div>
        <div className="hint">
          {segments[current + 1]?.text || "End of script"}
        </div>
      </div>
      <section className="fields">
        {onTimed ? (
          <p className="hint" role="status">
            {notice ||
              "Start when you begin speaking. Advance after each cue. Only timing is captured."}
          </p>
        ) : (
          <input
            type="range"
            min="0"
            max={duration}
            step=".1"
            value={time}
            onChange={(e) => seek(+e.target.value)}
            aria-label="Script position"
          />
        )}
        <div className="actions-inline">
          {onTimed ? (
            <>
              <button onClick={advance}>
                {!playing
                  ? "Start timing"
                  : current === segments.length - 1
                    ? "Finish timing"
                    : "Next cue"}
              </button>
              <button
                className="secondary"
                disabled={!playing}
                onClick={() => reset()}
              >
                Restart
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  if (time >= duration) seek(0);
                  play(!playing);
                }}
              >
                {playing ? "Pause" : time >= duration ? "Replay" : "Play"}
              </button>
              <button
                className="secondary"
                disabled={current === 0 && time === 0}
                onClick={() => seek(segments[Math.max(0, current - 1)].start)}
              >
                Previous
              </button>
              <button
                className="secondary"
                disabled={time >= duration}
                onClick={() => seek(segments[current].end)}
              >
                Next
              </button>
            </>
          )}
          <button
            className="secondary"
            aria-pressed={mirror}
            onClick={() => flip(!mirror)}
          >
            Mirror {mirror ? "on" : "off"}
          </button>
          {!onTimed && (
            <label>
              Speed
              <select value={speed} onChange={(e) => setSpeed(+e.target.value)}>
                {[0.5, 0.75, 1, 1.25, 1.5].map((v) => (
                  <option key={v} value={v}>
                    {v}×
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Text size
            <input
              type="range"
              min="22"
              max="78"
              value={size}
              onChange={(e) => setSize(+e.target.value)}
            />
          </label>
        </div>
      </section>
    </section>
  );
}
