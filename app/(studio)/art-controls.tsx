"use client";
import {
  Check,
  RotateCcw,
  Play,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import { options, basics, style, type FontControls } from "./font-presets";
import { trios, selection } from "@/lib/typefaces";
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

import type { Monitor } from "./finish-reel";
type Props = FontControls &
  Pick<ArtProps, "changeArt"> & {
    monitor?: Monitor;
    cancel: () => void;
    download: () => void;
    showCaptions: () => void;
    clip?: string;
    start: number;
    focus: number;
    upload: React.ReactNode;
    onPreview?: () => void;
  };
const featured = [
  "Barlow 700",
  ...Object.keys(trios).filter((t) => /^Trio (191|355) /.test(t)),
];
const styles = [...options].sort(
  (x, y) => (featured.indexOf(x) + 1 || 100) - (featured.indexOf(y) + 1 || 100),
);
export function ArtControls({
  art,
  value,
  apply,
  disabled,
  changeArt,
  sample,
  edit,
  clip,
  start,
  focus,
  upload,
  onPreview,
  monitor,
  cancel,
  download,
  showCaptions,
}: Props) {
  const [replay, play] = useState(0);
  const [page, browse] = useState<number>();
  const from = page ?? Math.max(0, Math.floor(styles.indexOf(value) / 3) * 3);
  const [test, tryOnly] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const name = selection(value);
  const demo = test || (!clip && !art.hook.trim());
  const edited = !test && monitor?.url;
  const [customize, toggle] = useState(false);
  const text = test ? sample : art.hook;
  useEffect(() => {
    const v = video.current;
    if (!edited && v?.readyState) {
      v.pause();
      v.currentTime = start;
    }
  }, [clip, start, edited]);
  return (
    <div className={css.workspace}>
      <div className={css.viewer}>
        <div className={css.portrait} data-color={art.color}>
          {edited ? (
            <video
              key={edited}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (
                  !v.paused ||
                  (!art.hook.trim() && !monitor?.speech && !art.sections.length)
                )
                  return;
                const at = Math.min(
                  v.duration * 0.45,
                  art.animation === "Typewriter" ? 1 : 0.56,
                );
                if (!Number.isFinite(at)) return;
                v.currentTime = at;
                v.addEventListener(
                  "play",
                  () => {
                    if (Math.abs(v.currentTime - at) < 0.1) v.currentTime = 0;
                  },
                  { once: true },
                );
              }}
              aria-label="Reel preview"
              src={edited}
              ref={video}
              controls
              playsInline
              style={{ objectFit: "contain" }}
            />
          ) : (
            <>
              {" "}
              {clip ? (
                <video
                  key={clip}
                  ref={video}
                  src={clip}
                  muted
                  playsInline
                  controls
                  aria-label="Style preview footage"
                  onLoadedMetadata={(e) => {
                    e.currentTarget.currentTime = start;
                  }}
                  style={{ objectPosition: focus + "% center" }}
                />
              ) : (
                <svg
                  className={css.scene}
                  aria-hidden="true"
                  viewBox="0 0 270 480"
                  preserveAspectRatio="none"
                >
                  <defs>
                    <linearGradient id="reelSky" x2="0" y2="1">
                      <stop stopColor="#445b77" />
                      <stop offset=".45" stopColor="#abadaf" />
                      <stop offset=".7" stopColor="#efc9aa" />
                      <stop offset="1" stopColor="#967e72" />
                    </linearGradient>
                    <linearGradient id="reelSea" x2=".15" y2="1">
                      <stop stopColor="#beaf9f" />
                      <stop offset="1" stopColor="#495969" />
                    </linearGradient>
                    <filter id="reelNoise">
                      <feTurbulence
                        type="fractalNoise"
                        baseFrequency=".8"
                        numOctaves="3"
                        stitchTiles="stitch"
                      />
                    </filter>
                  </defs>
                  <path fill="url(#reelSky)" d="M0 0h270v480H0z" />
                  <circle
                    fill="#ffebc9"
                    opacity=".91"
                    cx="183"
                    cy="285"
                    r="20"
                  />
                  <path fill="url(#reelSea)" d="M0 335h270v145H0z" />
                  <path
                    fill="#677383"
                    d="M270 291l-19 4-7 6-24 8-7 8-38 11-34 7h129z"
                  />
                  <path
                    fill="#455566"
                    d="M0 253l24 13 14 22 14 4 12 15 22 5 22 21 32 9H0z"
                  />
                  <path
                    fill="#283b4d"
                    d="M0 303l16 4 25 17 12 14 40 13 9 6-30 6-22 11-50-1z"
                  />
                  <path
                    fill="#273745"
                    d="M270 377l-21 9-10 16-24 8-19 16-48 26-43 28h165z"
                  />
                  <path
                    fill="#1a2838"
                    d="M0 362l19-9 23 9 4 10 32 7 13 18 14 2 17 25 30 8 12 19 40 29H0z"
                  />
                  <path
                    stroke="#fbe5c8"
                    opacity=".56"
                    d="M166 339h32m-24 4h23m-30 5h20m-10 2h13m-31 6h42m-18 4h23m-50 8h39m-18 6h15m-28 8h38"
                  />
                  <path
                    filter="url(#reelNoise)"
                    opacity=".11"
                    d="M0 0h270v480H0z"
                  />
                </svg>
              )}
              {demo && (
                <div
                  className={css.kicker}
                  style={{ ...style(value, 2), color: palettes[art.color][2] }}
                >
                  CREATOR NOTES
                </div>
              )}
              {(demo || art.hook.trim()) && (
                <HookCanvas
                  key={replay}
                  overlay
                  art={art}
                  value={value}
                  preview={
                    demo
                      ? test
                        ? sample.trim() || "off script"
                        : "off script"
                      : undefined
                  }
                />
              )}
              {demo && (
                <div
                  className={css.accent}
                  style={{ ...style(value, 1), color: palettes[art.color][0] }}
                >
                  behind the scenes
                </div>
              )}
              {(demo || art.hook.trim()) && (
                <>
                  {" "}
                  <div className={css.badge}>
                    {demo ? "Sample" : "Hook preview"}
                  </div>
                  <button
                    type="button"
                    className={css.replay}
                    aria-label="Replay hook"
                    title="Replay hook"
                    onClick={() => play((n) => n + 1)}
                  >
                    <RotateCcw size={16} />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
      <div className={css.panel}>
        <h3 className={css.title}>
          {!clip
            ? "Start with your video"
            : monitor?.progress != null
              ? "Editing your reel…"
              : edited
                ? "Your edit is ready"
                : "Preview your edit"}
        </h3>
        <p className={css.explain}>
          {!clip
            ? "Drop up to 10 clips for an automatic first cut. Speech captions depend on your browser."
            : monitor?.error ||
              (monitor?.progress != null
                ? "Working on this device · " + monitor.progress + "%"
                : edited
                  ? monitor?.speech
                    ? "Play the preview to check the timing and wording."
                    : "No speech captions yet. Add subtitles or write a hook in Customize style."
                  : "Check your changes in the rendered preview.")}
        </p>
        <div className={css.actions}>
          {monitor?.progress != null ? (
            <button type="button" onClick={cancel}>
              Cancel
            </button>
          ) : (
            <>
              {edited ? (
                <button type="button" disabled={disabled} onClick={download}>
                  Download HD
                </button>
              ) : onPreview ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    video.current?.pause();
                    tryOnly(false);
                    onPreview();
                  }}
                >
                  <Play size={15} />
                  Preview reel
                </button>
              ) : null}
              {upload}
            </>
          )}
        </div>
        {monitor?.filename && monitor.url && (
          <a href={monitor.url} download={monitor.filename}>
            Save another copy
          </a>
        )}
        {clip && !monitor?.speech && monitor?.progress == null && (
          <button className={css.toggle} type="button" onClick={showCaptions}>
            Add transcript or subtitles
          </button>
        )}
        <button
          type="button"
          className={css.more}
          aria-expanded={customize}
          onClick={() => {
            if (customize) tryOnly(false);
            toggle(!customize);
          }}
        >
          Customize style <span>{customize ? "−" : "+"}</span>
        </button>
        {!customize && (
          <small className={css.explain}>
            {value.split(" · ")[0]} · {art.color} · {art.animation}
          </small>
        )}
        <div
          className={css.custom}
          style={{ display: customize ? "grid" : "none" }}
        >
          <label className="check">
            <input
              type="checkbox"
              checked={!!art.automatic}
              disabled={disabled}
              onChange={(e) =>
                changeArt({ ...art, automatic: e.target.checked })
              }
            />
            Automatic hook and accents
          </label>
          <div className={css.line}>
            <strong>Opening hook</strong>
            <button
              type="button"
              className={css.toggle}
              onClick={() => tryOnly(!test)}
            >
              {test ? "Back to reel text" : "Try sample text"}
            </button>
          </div>
          <input
            aria-label={test ? "Font preview text" : "Opening hook"}
            disabled={disabled}
            maxLength={test ? 32 : 90}
            value={text}
            placeholder={
              test
                ? "off script"
                : art.automatic
                  ? "Use opening words or type your own…"
                  : "Type your opening line…"
            }
            onChange={(e) =>
              test
                ? edit(e.target.value)
                : changeArt({ ...art, hook: e.target.value })
            }
          />
          <div className={css.line}>
            <strong>Font preset</strong>
            <div className={css.pick}>
              <select
                aria-label="Reel font preset"
                disabled={disabled}
                value={value}
                onChange={(e) => {
                  browse(undefined);
                  apply(e.target.value as Props["value"]);
                }}
              >
                <optgroup label="Editorial trios">
                  {Object.keys(trios).map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </optgroup>
                <optgroup label="Individual fonts">
                  {options
                    .filter((n) => selection(n).length === 1)
                    .map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                </optgroup>
                <optgroup label="Defaults">
                  {basics.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>
          <div className={css.fonts}>
            <button
              type="button"
              aria-label="Previous font presets"
              onClick={() =>
                browse(
                  from === 0
                    ? Math.floor((styles.length - 1) / 3) * 3
                    : from - 3,
                )
              }
            >
              <ChevronLeft size={16} />
            </button>
            {styles.slice(from, from + 3).map((n) => (
              <button
                key={n}
                type="button"
                disabled={disabled}
                aria-label={"Apply " + n}
                title={n}
                aria-pressed={value === n}
                onClick={() => apply(n)}
              >
                <span style={style(n, 0)}>Story</span>
                <small>{selection(n)[0]?.replace(/ \d{3}.*$/, "")}</small>
                {value === n && <Check size={13} />}
              </button>
            ))}
            <button
              type="button"
              aria-label="Next font presets"
              onClick={() => browse(from + 3 >= styles.length ? 0 : from + 3)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          {name.length > 1 && (
            <small className={css.trio}>{name.join(" · ")}</small>
          )}
          <div className={css.line}>
            <strong>Color palette</strong>
            <span>{art.color}</span>
          </div>
          <div className={css.swatches}>
            {(Object.keys(palettes) as Art["color"][]).map((color) => {
              const [ink, paper, accent] = palettes[color];
              return (
                <button
                  key={color}
                  type="button"
                  disabled={disabled}
                  title={color}
                  aria-label={color}
                  aria-pressed={art.color === color}
                  onClick={() => changeArt({ ...art, color })}
                  style={{ background: paper, color: ink }}
                >
                  Aa
                  <span style={{ background: accent }} />
                  {art.color === color && <Check size={12} />}
                </button>
              );
            })}
          </div>
          <div className={css.line}>
            <strong>Hook animation</strong>
          </div>
          <div className={css.effects}>
            {animations.map((n) => (
              <button
                type="button"
                key={n}
                disabled={disabled}
                aria-pressed={art.animation === n}
                onClick={() => {
                  changeArt({ ...art, animation: n });
                  play((v) => v + 1);
                }}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
export function HookCanvas({
  art,
  value,
  overlay = false,
  preview,
}: {
  art: Art;
  value: string;
  overlay?: boolean;
  preview?: string;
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
          preview || art.hook.trim() || "off script",
          t,
          preview ? 0.415 : overlay ? 0.28 : 0.5,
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
  }, [art, value, overlay, preview]);
  return (
    <canvas
      ref={ref}
      width={720}
      height={overlay ? 1280 : 675}
      className={overlay ? css.overlay : css.demo}
      aria-label={
        "Hook preview · " + (preview || art.hook.trim() || "off script")
      }
    />
  );
}
