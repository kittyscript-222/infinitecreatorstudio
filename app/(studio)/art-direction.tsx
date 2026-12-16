"use client";
import { useEffect, useRef, useState } from "react";
import { draw } from "@/lib/render";
import type { Draft } from "@/lib/ai/model";
import css from "../briefing.module.css";
type Style = Draft["style"];
const designs: { name: string; style: Style }[] = [
  {
    name: "Journal",
    style: {
      palette: ["#fffbf4", "#24201e", "#a24020"],
      alignment: "left",
      size: 92,
      fonts: "Serif",
    },
  },
  {
    name: "Midnight",
    style: {
      palette: ["#101930", "#f5f8ff", "#81b4ff"],
      alignment: "center",
      size: 104,
      fonts: "Sans",
    },
  },
  {
    name: "Field notes",
    style: {
      palette: ["#e7f4eb", "#112e29", "#12736a"],
      alignment: "left",
      size: 76,
      fonts: "Mono",
    },
  },
];
function Preview({
  draft,
  style,
  story,
}: {
  draft: Draft;
  style: Style;
  story: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current)
      draw(ref.current, { ...draft, style }, 0, undefined, story);
  }, [draft, style, story]);
  return (
    <canvas
      aria-hidden="true"
      ref={ref}
      style={{ width: "100%", borderRadius: 8 }}
    />
  );
}
export default function ArtDirection({
  draft,
  story,
  apply,
  disabled,
}: {
  draft: Draft;
  story: boolean;
  apply: (v: Style) => void;
  disabled: boolean;
}) {
  const [expanded, show] = useState(false);
  const [original, remember] = useState<Style>();
  return (
    <details className={css.box} onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Compare three design directions</summary>
      {expanded && (
        <div className={css.rows}>
          <p>
            Preview the opening slide. Selecting a style changes the whole deck
            and replaces any photo background with a solid color.
          </p>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3,minmax(0,1fr))",
              gap: 8,
            }}
          >
            {designs.map(({ name, style }) => (
              <button
                key={name}
                className="secondary small"
                type="button"
                disabled={disabled}
                style={{ display: "grid", padding: 5, gap: 6, fontSize: 13 }}
                onClick={() => {
                  remember(original ?? draft.style);
                  apply({ ...style, photo: undefined });
                }}
              >
                <Preview draft={draft} style={style} story={story} />
                {name}
              </button>
            ))}
          </div>
          {original && (
            <button
              className="secondary small"
              disabled={disabled}
              onClick={() => {
                apply({ ...original, photo: original.photo });
                remember(undefined);
              }}
              type="button"
            >
              Restore original design
            </button>
          )}
        </div>
      )}
    </details>
  );
}
