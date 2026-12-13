"use client";
import { useEffect, useRef, useState } from "react";
import { prepareScript } from "@/lib/prompter";
import { download } from "@/lib/render";
import { srt } from "@/lib/edit";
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

export default function Rehearse({ text }: { text: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reading, setReading] = useState(false);
  const [pace, setPace] = useState(140);
  const { count, duration, segments } = prepareScript(text, pace);
  return (
    <div className="fields">
      <label>
        Reading pace · {pace} words per minute
        <input
          type="range"
          min="60"
          max="240"
          step="5"
          value={pace}
          onChange={(event) => setPace(Number(event.currentTarget.value))}
        />
      </label>
      <span className="eyebrow">
        {count} words · {Math.ceil(duration)} seconds · {segments.length} cues
      </span>
      <div className="actions-inline">
        <button
          disabled={!count}
          onClick={() => {
            dialog.current?.showModal();
            setReading(true);
          }}
        >
          Start rehearsal
        </button>
        <button
          className="secondary"
          disabled={!count}
          onClick={() => {
            const cues = segments.map(({ start, end, text }) => ({
              start,
              end,
              word: text,
            }));
            download(
              new Blob([srt(cues)], { type: "application/x-subrip" }),
              "script.srt",
            );
          }}
        >
          Download timed SRT
        </button>
      </div>
      <p className="hint">
        Caption timing follows your selected pace. Adjust it to match your
        recording before posting.
      </p>
      <dialog
        ref={dialog}
        aria-label="Teleprompter"
        className="rehearsal"
        onClose={() => setReading(false)}
      >
        {reading && (
          <Reader
            segments={segments}
            duration={duration}
            onBack={() => dialog.current?.close()}
          />
        )}
      </dialog>
    </div>
  );
}
