"use client";
import { useEffect, useRef, useState } from "react";
import { animations, palettes, title, type Art } from "@/lib/reel-art";
import { prepareTypeface } from "@/lib/typefaces";
import css from "./art-controls.module.css";

export type ArtProps = {
  art: Art;
  changeArt: (next: Art) => void;
  disabled: boolean;
  value: string;
};
export function ArtControls({ art, changeArt, disabled, value }: ArtProps) {
  const [replay, play] = useState(0);
  return (
    <fieldset className={css.controls} disabled={disabled}>
      <legend>Hook &amp; colors</legend>
      <div className={css.split}>
        <HookCanvas key={replay} art={art} value={value} />
        <div className={css.inputs}>
          <label>
            Opening hook
            <input
              value={art.hook}
              maxLength={90}
              placeholder="Add a hook to your reel"
              onChange={(e) => changeArt({ ...art, hook: e.target.value })}
            />
          </label>
          <span>Color preset · {art.color}</span>
          <div className={css.swatches}>
            {(Object.keys(palettes) as Art["color"][]).map((color) => {
              const [ink, paper, accent] = palettes[color];
              return (
                <button
                  key={color}
                  type="button"
                  aria-label={color}
                  title={color}
                  aria-pressed={art.color === color}
                  onClick={() => changeArt({ ...art, color })}
                  style={{ background: paper, color: ink }}
                >
                  Aa
                  <span style={{ background: accent }} />
                </button>
              );
            })}
          </div>
          <div className={css.row}>
            <label>
              Hook animation
              <select
                value={art.animation}
                onChange={(e) =>
                  changeArt({
                    ...art,
                    animation: e.target.value as Art["animation"],
                  })
                }
              >
                {animations.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="secondary"
              onClick={() => play((v) => v + 1)}
            >
              Replay
            </button>
          </div>
          <small>
            {art.hook.trim()
              ? "The opening hook appears in Preview edits and the finished reel."
              : "Sample text stays in the preview. Enter a hook to include it in your reel."}
          </small>
        </div>
      </div>
    </fieldset>
  );
}
export function HookCanvas({
  art,
  value,
  overlay = false,
}: {
  art: Art;
  value: string;
  overlay?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext("2d")!;
    let timer = 0,
      disposed = false;
    function start() {
      if (disposed) return;
      const startAt = performance.now();
      const draw = (now: number) => {
        const t = (now - startAt) / 1000;
        c.clearRect(0, 0, canvas.width, canvas.height);
        title(
          c,
          canvas.width,
          canvas.height,
          value,
          art,
          art.hook.trim() || "off script",
          t,
          overlay ? 0.31 : 0.5,
        );
        if (t < 1.1) timer = requestAnimationFrame(draw);
      };
      timer = requestAnimationFrame(draw);
    }
    void prepareTypeface(value).then(start, start);
    return () => {
      disposed = true;
      cancelAnimationFrame(timer);
    };
  }, [art, value, overlay]);
  return (
    <canvas
      ref={ref}
      width={720}
      height={overlay ? 1280 : 675}
      className={overlay ? css.overlay : css.demo}
      aria-label={"Hook preview · " + (art.hook.trim() || "off script")}
    />
  );
}
