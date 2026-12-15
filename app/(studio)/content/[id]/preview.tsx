"use client";
import { reportFailure } from "@/lib/failures";
import { useState, useRef, useEffect } from "react";
import type { Draft } from "@/lib/ai/model";
import { picture, draw } from "@/lib/render";
export default function Preview({ draft }: { draft: Draft }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [index, show] = useState(0),
    [error, fail] = useState(false);
  useEffect(() => {
    let live = true;
    picture(draft)
      .then((image) => {
        if (live && canvas.current) {
          draw(canvas.current, draft, index, image, !!draft.story);
          fail(false);
        }
      })
      .catch((failure: unknown) => {
        reportFailure("content.preview", failure);
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [draft, index]);
  return (
    <div>
      {error && (
        <p role="alert">
          Background unavailable. Choose a replacement in the editor.
        </p>
      )}
      <canvas
        ref={canvas}
        hidden={error}
        className="artboard"
        style={{ maxWidth: 300 }}
        aria-label={draft.lines[index]}
      />
      <div className="tabs justify-center">
        {draft.lines.map((_, i) => (
          <button
            type="button"
            key={i}
            className={index === i ? "" : "secondary"}
            aria-pressed={index === i}
            aria-label={"Show slide " + (i + 1)}
            onClick={() => show(i)}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  );
}
