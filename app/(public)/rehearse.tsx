"use client";
import { useEffect, useRef, useState } from "react";
import { prepareScript, applyTiming } from "@/lib/prompter";
import { download } from "@/lib/render";
import { srt } from "@/lib/edit";
import { webVtt } from "@/lib/reel-subtitles";
import Reader from "../(studio)/teleprompter/[id]/reader";

export function useLeaveWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

export default function Rehearse({
  text,
  initial,
  onTiming,
}: {
  text: string;
  initial?: { pace: number; ends?: number[] };
  onTiming?: (pace: number, ends?: number[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reading, setReading] = useState<"play" | "time" | null>(null);
  const [pace, setPace] = useState(initial?.pace ?? 140);
  const [take, setTake] = useState<
    | {
        text: string;
        ends: number[];
        exported: boolean;
      }
    | undefined
  >(initial?.ends ? { text, ends: initial.ends, exported: false } : undefined);
  const timed = take?.text === text ? take : undefined;
  useLeaveWarning(!!timed && !timed.exported);
  const script = prepareScript(text, pace);
  const { count, duration, segments } = timed
    ? applyTiming(script, timed.ends)
    : script;
  function start(mode: "play" | "time") {
    dialog.current?.showModal();
    setReading(mode);
  }
  function save(format: "srt" | "vtt") {
    const captions = srt(
      segments.map(({ start, end, text }) => ({ start, end, word: text })),
    );
    const vtt = format === "vtt";
    download(
      new Blob([vtt ? webVtt(captions) : captions], {
        type: vtt ? "text/vtt" : "application/x-subrip",
      }),
      "script." + format,
    );
    if (timed) setTake({ ...timed, exported: true });
  }
  return (
    <div className="fields">
      {timed ? (
        <div className="row">
          <span role="status">Using your reading times</span>
          <button
            className="secondary small"
            onClick={() => {
              setTake(undefined);
              onTiming?.(pace);
            }}
          >
            Reset to pace
          </button>
        </div>
      ) : (
        <label>
          Reading pace · {pace} words per minute
          <input
            type="range"
            min="60"
            max="240"
            step="5"
            value={pace}
            onChange={(event) => {
              const n = Number(event.currentTarget.value);
              setPace(n);
              onTiming?.(n);
            }}
          />
        </label>
      )}
      <span className="eyebrow">
        {count} words · {Number(duration.toFixed(2))} seconds ·{" "}
        {segments.length} cues
      </span>
      <div className="actions-inline">
        <button disabled={!count} onClick={() => start("play")}>
          Start rehearsal
        </button>
        <button
          disabled={!count}
          className="secondary"
          onClick={() => start("time")}
        >
          Time my reading
        </button>
      </div>
      <p className="hint">
        {timed
          ? "Rehearse to review your timing. Download captions before changing the script or timing a new take."
          : "Use your reading pace or tap through the cues as you speak. Your microphone stays off."}
      </p>
      <div className="actions-inline">
        <button
          className="secondary"
          disabled={!count}
          onClick={() => save("srt")}
        >
          Download timed SRT
        </button>
        <button
          className="secondary"
          disabled={!count}
          onClick={() => save("vtt")}
        >
          Download WebVTT
        </button>
      </div>
      {count > 0 &&
        (duration > 60 || count > 1000 || /\S{101}/u.test(text)) && (
          <p className="hint">
            For Reel Studio, keep a take within 60 seconds and 1,000 words, with
            up to 100 characters per word.
          </p>
        )}
      <dialog
        ref={dialog}
        aria-label="Teleprompter"
        className="rehearsal"
        onClose={() => setReading(null)}
      >
        {reading && (
          <Reader
            segments={segments}
            duration={duration}
            onTimed={
              reading === "time"
                ? (ends) => {
                    setTake({ text, ends, exported: false });
                    onTiming?.(pace, ends);
                    dialog.current?.close();
                  }
                : undefined
            }
            onBack={() => dialog.current?.close()}
          />
        )}
      </dialog>
    </div>
  );
}
