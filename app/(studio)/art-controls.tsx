"use client";
import {
  SceneFrames,
  gallery,
  prepareScene,
  isScene,
} from "@/lib/storyboard-motion";
import { isOpening } from "@/lib/openings";
import { previewCaptions } from "@/lib/reel-captions";
import { hookHold } from "@/lib/auto-direction";
import { isDepth, crownTracker } from "@/lib/depth-hooks";
import {
  hasPortraitLayout,
  drawPhotos,
  motionName,
  placements,
  isPhotoStyle,
  decodePhotos,
} from "@/lib/tiered-hooks";
import { starletSample, starletFrame, type StarletFrame } from "@/lib/starlet";
import { faceMeter } from "@/lib/face-frame";
import {
  X,
  Check,
  ChevronLeft,
  RotateCcw,
  Play,
  ChevronRight,
  ChevronDown,
  Layers,
  Camera,
  Sparkles,
  Captions,
  Images,
  AudioLines,
  Scissors,
} from "lucide-react";
import { options, basics, style, type FontControls } from "./font-presets";
import { trios, selection } from "@/lib/typefaces";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  templates,
  classic,
  templateNames,
  prepareHook,
  isTemplate,
} from "@/lib/hook-templates";
import {
  basicMotions,
  locate,
  paintSection,
  palettes,
  hookFace,
  title,
  type Art,
} from "@/lib/reel-art";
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
    opening?: string;
    timelineStart: number;
    boardDuration: number;
    openingStart: number;
    openingLength: number;
    clip?: string;
    start: number;
    focus: number;
    record: () => void;
    preset: (next: Art, face: FontControls["value"]) => void;
    reference?: React.ReactNode;
    upload: React.ReactNode;
    onPreview?: () => void;
  };

const presets: {
  name: string;
  animation: Art["animation"];
  color: Art["color"];
  face: Props["value"];
}[] = [
  {
    name: "Typewriter",
    animation: "Typewriter",
    color: "Champagne",
    face: "Barlow 700",
  },
  {
    name: "Clean cut",
    animation: "Fade",
    color: "Studio white",
    face: "Barlow 700",
  },
  ...Object.keys(trios).map((face, i) => ({
    face: face as Props["value"],
    name: [
      "Daybook",
      "Playful",
      "Paper cut",
      "Handwritten",
      "Atelier",
      "Cover story",
      "Soft spoken",
      "In focus",
      "Vogue",
      "Sketchbook",
      "Field notes",
      "Column",
      "Studio light",
      "The essay",
      "Gallery",
      "Byline",
      "Sunday",
      "Dispatch",
      "Memoir",
      "After hours",
      "On camera",
      "Letterpress",
      "Runway",
      "Headliner",
      "Big idea",
      "Monograph",
      "Premiere",
    ][i],
    animation: (
      [
        "Margin notes",
        "Headline pop",
        "Paper portrait",
        "Autograph",
        "New classic",
        "Cover story",
        "Soft focus",
        "Focus pull",
        "Starlet",
        "Pen loop",
        "Corner duet",
        "Spine flip",
        "Halo type",
        "Off centre",
        "Photo fan",
        "Afterthought",
        "Rosewater",
        "Hard cut",
        "Film strip",
        "Film titles",
        "Iris cover",
        "Step cut",
        "Bias cut",
        "Two levels",
        "Type lift",
        "Grid shift",
        "Split cover",
      ] as const
    )[i],
    color: (
      [
        "Studio white",
        "Butter",
        "Blue hour",
        "Espresso",
        "Champagne",
        "Ink on paper",
        "Rose",
      ] as const
    )[i % 7],
  })),
];
function sampleTitle(animation: Art["animation"]) {
  if (isOpening(animation)) return "How I film my reels";
  return hasPortraitLayout(animation) && animation !== "Paper portrait"
    ? starletSample
    : "your ideas stand out";
}

type Layout = NonNullable<Art["hookLayout"]>;
type Piece = "top" | "bottom" | "both" | number;
type Rect = { x: number; y: number; r: number; b: number };
type PaintHook = (
  layout: Layout,
  mask?: { ctx: CanvasRenderingContext2D; layer: "top" | "bottom" },
) => void;
function textBounds(
  paint: PaintHook,
  layout: Layout,
  layer: "top" | "bottom",
): Rect | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = 270;
  canvas.height = 480;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  paint(layout, { ctx, layer });
  const pixels = ctx.getImageData(0, 0, 270, 480).data;
  let left = 270,
    right = -1,
    top = 480,
    bottom = -1;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 60) continue;
    const k = (i - 3) / 4,
      x = k % 270,
      y = Math.floor(k / 270);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) return;
  return {
    x: left / 270,
    y: top / 480,
    r: (right + 1) / 270,
    b: (bottom + 1) / 480,
  };
}
function useHookPlacement(
  art: Art,
  change: (art: Art) => void,
  disabled: boolean,
  gallery?: { linked: boolean; preview: (layout?: Layout) => void },
) {
  const dragged = useRef(false);
  const paint = useRef<PaintHook | null>(null);
  const [mode, setMode] = useState<"top" | "bottom" | "both" | null>(null);
  const [held, hold] = useState<Piece | null>(null);
  const drag = useRef<{
    piece: Piece;
    id: number;
    left: number;
    top: number;
    box: Rect;
    initial: Layout;
    next: Layout;
  } | null>(null);
  const layout = {
    ...art.hookLayout,
    images: art.sections[0]?.hookOffsets ?? art.hookLayout?.images,
  };
  function save(next: Layout) {
    const sections = art.sections.map((s, i) =>
      i === 0 && s.hookOffsets ? { ...s, hookOffsets: undefined } : s,
    );
    change({ ...art, sections, hookLayout: next });
  }
  function pick(
    x: number,
    y: number,
    frame?: number,
  ): { piece: Piece; box: Rect } | undefined {
    if (!paint.current && frame === undefined) return;
    const a =
        frame === undefined
          ? textBounds(paint.current!, layout, "top")
          : undefined,
      b =
        frame === undefined
          ? textBounds(paint.current!, layout, "bottom")
          : undefined;
    const both =
      a && b
        ? {
            x: Math.min(a.x, b.x),
            y: Math.min(a.y, b.y),
            r: Math.max(a.r, b.r),
            b: Math.max(a.b, b.b),
          }
        : (a ?? b);
    const candidates = new Map<Piece, Rect>();
    if (a) candidates.set("top", a);
    if (b) candidates.set("bottom", b);
    if (isPhotoStyle(art.animation))
      placements[art.animation].forEach(([l, t, w, h], i) => {
        if (gallery ? frame !== i : !art.hookPhotos?.[i]) return;
        const x = l / 1080 + (layout.images?.[i]?.x ?? 0),
          y = t / 1920 + (layout.images?.[i]?.y ?? 0);
        candidates.set(i, { x, y, r: x + w / 1080, b: y + h / 1920 });
      });
    if (gallery?.linked && both) return { piece: "both", box: both };
    if (mode === "both" && both) return { piece: mode, box: both };
    if (mode && candidates.has(mode))
      return { piece: mode, box: candidates.get(mode)! };
    let best: { piece: Piece; box: Rect } | undefined,
      min = Infinity;
    for (const [piece, box] of candidates) {
      const dx = Math.max(0, box.x - x, x - box.r),
        dy = Math.max(0, box.y - y, y - box.b);
      const score = Math.hypot(dx, (dy * 16) / 9);
      if (score < min) {
        best = { piece, box };
        min = score;
      }
    }
    return best;
  }
  function move(
    piece: Piece,
    box: Rect,
    start: Layout,
    dx: number,
    dy: number,
  ) {
    const clamp = (n: number, min: number, max: number) =>
      Math.min(max, Math.max(min, n));
    const x = clamp(dx, -box.x, 1 - box.r),
      y = clamp(dy, -box.y, 1 - box.b);
    const shift = (p?: { x: number; y: number }) => ({
      x: clamp((p?.x ?? 0) + x, -1, 1),
      y: clamp((p?.y ?? 0) + y, -1, 1),
    });
    const next = { ...start };
    if (piece === "top" || piece === "both") next.top = shift(start.top);
    if (piece === "bottom" || piece === "both")
      next.bottom = shift(start.bottom);
    if (typeof piece === "number") {
      const images = [...(start.images ?? [])];
      while (images.length <= piece) images.push({ x: 0, y: 0 });
      images[piece] = shift(images[piece]);
      next.images = images;
    }
    paint.current?.(next);
    return next;
  }
  function release(cancel = false) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    gallery?.preview();
    hold(null);
    if (cancel) paint.current?.(d.initial);
    else if (d.next !== d.initial) save(d.next);
  }
  const handlers: React.HTMLAttributes<HTMLDivElement> = {
    role: "group",
    tabIndex: disabled ? -1 : 0,
    "aria-label": "Reposition hook text and photos",
    onClickCapture(e) {
      if (dragged.current && e.detail > 0) {
        e.preventDefault();
        e.stopPropagation();
      }
      dragged.current = false;
    },
    onPointerDown(e) {
      dragged.current = false;
      const button = (e.target as Element).closest("button");
      if (button && !button.hasAttribute("data-frame")) return;
      if (disabled || !e.isPrimary || e.button !== 0) return;
      const el = e.currentTarget,
        r = el.getBoundingClientRect();
      const hit = pick(
        (e.clientX - r.left) / r.width,
        (e.clientY - r.top) / r.height,
        button ? Number(button.dataset.frame) : undefined,
      );
      if (!hit) return;
      (button ?? el).setPointerCapture(e.pointerId);
      (button ?? el).focus({ preventScroll: true });
      drag.current = {
        ...hit,
        id: e.pointerId,
        left: e.clientX,
        top: e.clientY,
        initial: layout,
        next: layout,
      };
      hold(hit.piece);
    },
    onPointerMove(e) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      if (
        !dragged.current &&
        Math.hypot(e.clientX - d.left, e.clientY - d.top) < 3
      )
        return;
      dragged.current = true;
      const r = e.currentTarget.getBoundingClientRect();
      d.next = move(
        d.piece,
        d.box,
        d.initial,
        (e.clientX - d.left) / r.width,
        (e.clientY - d.top) / r.height,
      );
      if (typeof d.piece === "number") gallery?.preview(d.next);
    },
    onPointerUp: (e) => {
      if (drag.current?.id === e.pointerId) release();
    },
    onPointerCancel: () => release(true),
    onLostPointerCapture: () => release(),
    onKeyDown(e) {
      if (e.key === "Escape") {
        release(true);
        return;
      }
      if (disabled || !e.key.startsWith("Arrow")) return;
      e.preventDefault();
      const frame = (e.target as HTMLElement).dataset.frame;
      const hit = pick(
        0.5,
        0.25,
        frame === undefined ? undefined : Number(frame),
      );
      if (!hit) return;
      const step = e.shiftKey ? 24 : 5;
      save(
        move(
          hit.piece,
          hit.box,
          layout,
          e.key === "ArrowLeft"
            ? -step / 720
            : e.key === "ArrowRight"
              ? step / 720
              : 0,
          e.key === "ArrowUp"
            ? -step / 1280
            : e.key === "ArrowDown"
              ? step / 1280
              : 0,
        ),
      );
    },
  };
  return {
    paint,
    handlers,
    mode,
    held,
    setMode,
    reset: () => {
      setMode(null);
      save({});
      paint.current?.({});
    },
  };
}

export function ArtControls({
  art,
  value,
  apply,
  disabled,
  changeArt,
  sample,
  edit,
  opening,
  timelineStart,
  boardDuration,
  openingStart,
  openingLength,
  clip,
  start,
  focus,
  upload,
  reference,
  onPreview,
  monitor,
  cancel,
  download,
  showCaptions,
  record,
  preset,
}: Props) {
  const [replay, play] = useState(0);
  const placement = useHookPlacement(art, changeArt, disabled);
  const [menu, open] = useState<
    "motions" | "presets" | "fonts" | "captions" | "colors"
  >();

  const video = useRef<HTMLVideoElement>(null);
  const hookText =
    art.hook.trim() ||
    art.sections[0]?.text.trim() ||
    (art.automatic ? monitor?.hook : "");
  const label = hookText || "";
  const previewText = label || sampleTitle(art.animation);
  const film = useMemo(
    () =>
      opening
        ? hookFilm(opening, openingStart, openingLength, focus)
        : undefined,
    [opening, openingStart, openingLength, focus],
  );
  const span =
    !art.hook.trim() &&
    art.automatic &&
    monitor?.hook &&
    monitor.track?.settings.editorial &&
    !monitor.track.settings.highlight
      ? hookHold(monitor.hook)
      : 3;
  const playback = useMemo(
    () => ({
      video,
      start,
      timelineStart,
      boardDuration,
      focus,
      track: monitor?.track,
      span,
      label,
      clip,
    }),
    [
      start,
      timelineStart,
      boardDuration,
      focus,
      monitor?.track,
      span,
      label,
      clip,
    ],
  );
  const edited = monitor?.url;
  const choice = presets.find(
    (p) =>
      p.face === value &&
      p.color === art.color &&
      p.animation === art.animation,
  );
  const openingFont = hookFace(art, value);
  const captionRole =
    monitor?.track?.settings.highlight ||
    monitor?.track?.settings.editorial === false
      ? 0
      : 1;
  function family(name: string, role: 0 | 1) {
    const faces = selection(name);
    return (faces[role] ?? faces[0])?.replace(/ \d{3}.*/, "") ?? name;
  }
  const [ink, , accent] = palettes[art.color];
  const toggle = (name: typeof menu) => open(menu === name ? undefined : name);
  useEffect(() => {
    const v = video.current;
    if (!edited && v?.readyState) {
      v.pause();
      v.currentTime = start;
    }
  }, [clip, start, edited]);

  return (
    <div
      className={css.workspace}
      onKeyDown={(e) => {
        if (
          e.key === "Escape" &&
          menu !== "fonts" &&
          menu !== "captions" &&
          menu !== "motions"
        )
          open(undefined);
      }}
    >
      <div className={css.media}>
        <h3 className={css.step}>
          <span>1</span>
          {clip ? "Your footage" : "Add footage"}
          {clip && <small>{boardDuration.toFixed(1)}s</small>}
        </h3>
        {clip && (
          <p className={css.explain}>
            {!clip
              ? "Upload or record a video to start."
              : edited
                ? monitor?.speech
                  ? "Play your edit to check the timing."
                  : "Preview ready. Add a hook or import speech captions."
                : monitor?.progress != null
                  ? "Editing your reel on this device…"
                  : "Check your changes with Preview reel."}
          </p>
        )}
        {!clip ? (
          <div className={css.drop}>
            {upload}
            <button
              type="button"
              className={css.record}
              disabled={disabled}
              onClick={record}
            >
              <Camera size={18} />
              Record a video
            </button>
          </div>
        ) : (
          <>
            <div className={css.viewer}>
              <div className={css.portrait}>
                {edited ? (
                  <video
                    key={edited}
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      if (
                        !v.paused ||
                        (!art.hook.trim() &&
                          !monitor?.speech &&
                          !art.sections.length)
                      )
                        return;
                      const at = Math.min(
                        v.duration * 0.45,
                        hasPortraitLayout(art.animation)
                          ? 1.58
                          : isTemplate(art.animation)
                            ? 1.18
                            : art.animation === "Typewriter"
                              ? 1
                              : 0.56,
                      );
                      if (!Number.isFinite(at)) return;
                      v.currentTime = at;
                      v.addEventListener(
                        "play",
                        () => {
                          if (Math.abs(v.currentTime - at) < 0.1)
                            v.currentTime = 0;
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

                    {(art.sections.length > 0 ||
                      label ||
                      monitor?.speech ||
                      (isPhotoStyle(art.animation) &&
                        art.hookPhotos?.some(Boolean))) && (
                      <HookCanvas
                        playback={playback}
                        overlay
                        value={value}
                        art={
                          art.sections.length
                            ? art
                            : { ...art, hook: previewText }
                        }
                      />
                    )}
                  </>
                )}
              </div>
            </div>
            <div className={css.actions}>
              {monitor?.progress != null ? (
                <button type="button" onClick={cancel}>
                  Cancel
                </button>
              ) : (
                <>
                  {edited ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={download}
                    >
                      Download HD
                    </button>
                  ) : onPreview ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        video.current?.pause();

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

            {monitor?.progress != null && (
              <span role="status">Editing · {monitor.progress}%</span>
            )}
            {monitor?.error && <p role="alert">{monitor.error}</p>}
          </>
        )}
      </div>
      <div className={css.panel}>
        <h3 className={css.step}>
          <span>2</span>Choose a style
        </h3>
        {reference}
        <button
          type="button"
          className={css.preset}
          aria-expanded={menu === "presets"}
          onClick={() => toggle("presets")}
        >
          <Layers size={23} />
          <span>
            <small>Editing preset</small>
            <strong>{choice?.name ?? "Custom"}</strong>
          </span>
          <b>
            View all {presets.length}
            <ChevronRight size={17} />
          </b>
        </button>
        {menu === "presets" && (
          <div className={css.list}>
            {presets.map((p) => (
              <button
                disabled={disabled}
                type="button"
                key={p.name}
                aria-pressed={choice === p}
                onClick={() => {
                  preset(
                    {
                      ...art,
                      customFont: false,
                      hookFont: undefined,
                      color: p.color,
                      animation: p.animation,
                      hookLayout: undefined,
                    },
                    p.face,
                  );
                  open(undefined);
                }}
              >
                <strong style={style(p.face, 0)}>{p.name}</strong>
                <small>
                  {motionName(p.animation)} · {p.color}
                </small>
              </button>
            ))}
          </div>
        )}
        <div className={css.twins}>
          <button
            type="button"
            style={{ gridColumn: "1 / -1" }}
            aria-expanded={menu === "colors"}
            onClick={() => toggle("colors")}
          >
            <small>
              Color palette
              <ChevronDown size={16} />
            </small>
            <strong>
              <i style={{ background: ink }} />
              <i style={{ background: accent }} />
              {art.color}
            </strong>
          </button>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={menu === "fonts"}
            onClick={() => toggle("fonts")}
          >
            <small>
              Hook font
              <ChevronDown size={16} />
            </small>
            <strong>
              <b style={art.customFont ? style(openingFont, 0) : undefined}>
                Aa
              </b>
              <span>
                {art.customFont ? family(openingFont, 0) : "Template fonts"}
              </span>
            </strong>
          </button>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={menu === "captions"}
            onClick={() => toggle("captions")}
          >
            <small>
              Caption font <ChevronDown size={16} />
            </small>
            <strong>
              <b style={style(value, captionRole)}>Aa</b>
              <span>{family(value, captionRole)}</span>
            </strong>
          </button>
        </div>
        {menu === "colors" && (
          <div className={css.list}>
            {(Object.keys(palettes) as Art["color"][]).map((color) => (
              <button
                type="button"
                key={color}
                aria-pressed={color === art.color}
                disabled={disabled}
                onClick={() => {
                  changeArt({ ...art, color });
                  open(undefined);
                }}
              >
                <strong>
                  <i style={{ background: palettes[color][0] }} />
                  <i style={{ background: palettes[color][2] }} />
                  {color}
                </strong>
              </button>
            ))}
          </div>
        )}
        {(menu === "fonts" || menu === "captions") && (
          <FontGallery
            key={menu}
            captionRole={menu === "captions" ? captionRole : undefined}
            value={menu === "captions" ? value : openingFont}
            {...{ art, disabled, sample, edit, film, previewText }}
            reset={() => {
              changeArt({ ...art, customFont: false, hookFont: undefined });
              play((n) => n + 1);
            }}
            apply={(face) => {
              if (menu === "captions") {
                if (face !== value) apply(face);
                return;
              }
              changeArt({ ...art, customFont: true, hookFont: face });
              play((n) => n + 1);
            }}
            close={() => open(undefined)}
          />
        )}
        <h3 className={css.step}>
          <span>3</span>Hook & captions
        </h3>
        <div className={css.headline}>
          <label htmlFor="reel-heading">
            Opening title{" "}
            <small>
              {art.hook.length}/{Math.max(80, art.hook.length)}
            </small>
          </label>
          <input
            id="reel-heading"
            disabled={disabled}
            value={art.hook}
            placeholder="Add an opening headline (optional)"
            maxLength={Math.max(80, art.hook.length)}
            onChange={(e) => changeArt({ ...art, hook: e.target.value })}
          />
          <small>
            {art.automatic
              ? "Leave blank for an automatic title from speech captions."
              : "Leave blank to skip the title."}
          </small>
        </div>
        <div className={css.line}>
          <strong>Hook motion</strong>
          <button
            type="button"
            className={css.toggle}
            aria-haspopup="dialog"
            aria-expanded={menu === "motions"}
            onClick={() => toggle("motions")}
          >
            Browse {templateNames.length} templates
            <ChevronRight size={16} />
          </button>
        </div>
        {menu === "motions" && (
          <MotionGallery
            film={film}
            label={label}
            {...{ value, art, disabled }}
            close={() => open(undefined)}
            commit={(animation, hookPhotos, hookLayout) => {
              if (
                art.animation !== animation ||
                art.hookPhotos !== hookPhotos ||
                art.hookLayout !== hookLayout
              )
                changeArt({
                  ...art,
                  animation,
                  hookLayout,
                  sections: art.sections.map((s, i) =>
                    i === 0 && s.hookOffsets
                      ? { ...s, hookOffsets: undefined }
                      : s,
                  ),
                  hookPhotos,
                  hookFont:
                    animation === art.animation ? art.hookFont : undefined,
                  customFont: animation === art.animation && !!art.customFont,
                });
              play((n) => n + 1);
            }}
          />
        )}
        <div className={css.hook}>
          <div
            className={css.mini + " " + css.dragHook}
            {...placement.handlers}
            data-moving={placement.held !== null}
          >
            {!film && (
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
                <circle fill="#ffebc9" opacity=".91" cx="183" cy="285" r="20" />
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
            <HookCanvas
              film={film}
              editor={placement.paint}
              key={replay}
              overlay
              art={art}
              value={value}
              preview={previewText}
            />
          </div>
          <div>
            <strong>
              {art.animation === "Starlet" && !art.customFont
                ? "Starlet · Golden Script"
                : motionName(art.animation) + " title"}
            </strong>
            <small>
              {placement.held !== null
                ? typeof placement.held === "number"
                  ? "Moving photo " + (placement.held + 1)
                  : placement.held === "both"
                    ? "Moving both lines"
                    : "Moving " + placement.held + " text"
                : "Drag text or photos on the preview."}
            </small>
            <div
              className={css.moveModes}
              role="group"
              aria-label="Hook placement"
            >
              {(["top", "bottom", "both"] as const).map((piece) => (
                <button
                  type="button"
                  key={piece}
                  disabled={disabled}
                  aria-pressed={placement.mode === piece}
                  onClick={() =>
                    placement.setMode(placement.mode === piece ? null : piece)
                  }
                >
                  {piece === "both"
                    ? "Together"
                    : piece === "top"
                      ? "Top"
                      : "Bottom"}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={css.toggle}
              disabled={disabled}
              onClick={placement.reset}
            >
              Reset position
            </button>
            <button
              type="button"
              className={css.toggle}
              onClick={() => play((n) => n + 1)}
            >
              <RotateCcw size={15} /> Replay hook
            </button>
          </div>
        </div>
        {clip && (
          <div className={css.captionRow}>
            <Captions size={18} />
            <strong>Speech captions</strong>
            <button
              type="button"
              className={css.toggle}
              disabled={disabled}
              onClick={showCaptions}
            >
              {monitor?.speech
                ? "Edit captions"
                : "Add transcript or subtitles"}
              <ChevronRight size={14} />
            </button>
          </div>
        )}
        <details className={css.info}>
          <summary>How automatic editing works</summary>
          <div className={css.features}>
            <span>
              <Sparkles />
              Animated hook and motion graphics
            </span>
            <span>
              <Captions />
              Captions timed to your voice
            </span>
            <span>
              <Images />
              Add your own photos or screenshots
            </span>
            <span>
              <AudioLines />
              Balanced voice
            </span>
            <span>
              <Scissors />
              Long pauses trimmed
            </span>
          </div>
          <small>
            English speech is processed on this device when your browser
            supports it.
          </small>
        </details>
      </div>
    </div>
  );
}
type Draw = (time: number, background?: HTMLCanvasElement) => void;
type Film = ReturnType<typeof hookFilm>;
// All visible choices share a decoder and the same media clock. Never seek the main player.
function hookFilm(
  source: string,
  start: number,
  length: number,
  focus: number,
) {
  const paints = new Set<Draw>();
  let release: (() => void) | undefined;
  function play() {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 640;
    const ctx = canvas.getContext("2d")!;

    let timer = 0,
      disposed = false,
      started = false,
      last = -1;
    const stop = Math.min(3, length);
    function tick() {
      if (disposed) return;
      const t = Math.max(0, video.currentTime - start);
      if (
        video.readyState >= 2 &&
        !video.seeking &&
        video.videoWidth &&
        t !== last
      ) {
        last = t;
        const w = video.videoWidth,
          h = video.videoHeight,
          sw = Math.min(w, (h * 9) / 16),
          sh = (sw * 16) / 9;
        ctx.drawImage(
          video,
          ((w - sw) * focus) / 100,
          (h - sh) / 2,
          sw,
          sh,
          0,
          0,
          360,
          640,
        );
        paints.forEach((draw) => draw(t, canvas));
      }
      if (t >= stop || video.ended) {
        video.pause();
        return;
      }
      timer = requestAnimationFrame(tick);
    }
    function begin() {
      if (disposed || started) return;
      started = true;
      void video.play().then(
        () => {
          if (!disposed) timer = requestAnimationFrame(tick);
        },
        () => {
          if (!disposed) {
            tick();
            cancelAnimationFrame(timer);
            paints.forEach((draw) => draw(1.4, canvas));
          }
        },
      );
    }
    video.onloadeddata = () => {
      const at = Math.min(start + 0.04, Math.max(0, video.duration - 0.04));
      if (at > 0) {
        video.onseeked = begin;
        video.currentTime = at;
      } else begin();
    };
    video.src = source;
    return () => {
      disposed = true;
      cancelAnimationFrame(timer);
      video.onloadeddata = null;
      video.onseeked = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }
  return {
    source,
    fork: () => hookFilm(source, start, length, focus),
    subscribe(draw: Draw) {
      paints.add(draw);
      if (!release) release = play();
      return () => {
        paints.delete(draw);
        if (!paints.size) {
          release?.();
          release = undefined;
        }
      };
    },
  };
}
type Playback = {
  video: React.RefObject<HTMLVideoElement | null>;
  start: number;
  timelineStart: number;
  boardDuration: number;
  focus: number;
  track?: Monitor["track"];
  span: number;
  label: string;
};

// Gallery samples hold their final frame. The editor overlay follows the visible
// source video instead, including pauses, scrubbing, and replay from the start.
function followPlayer(
  player: HTMLVideoElement,
  playback: Playback,
  depth: boolean,
  paint: (t: number, background?: HTMLCanvasElement, poster?: boolean) => void,
) {
  const crop = depth ? document.createElement("canvas") : undefined;
  if (crop) {
    crop.width = 360;
    crop.height = 640;
  }
  let raf = 0,
    last = -Infinity,
    started = !player.paused;
  function update() {
    cancelAnimationFrame(raf);
    if (!player.paused) started = true;
    const t = player.currentTime - playback.start + playback.timelineStart;
    const poster = !started && player.paused && Math.abs(t) < 0.04;
    if (t !== last || player.paused || player.seeking) {
      last = t;
      if (
        crop &&
        (t < playback.span || playback.boardDuration > 0) &&
        player.readyState >= 2 &&
        player.videoWidth
      ) {
        const w = player.videoWidth,
          h = player.videoHeight,
          sw = Math.min(w, (h * 9) / 16),
          sh = (sw * 16) / 9;
        crop
          .getContext("2d")!
          .drawImage(
            player,
            ((w - sw) * playback.focus) / 100,
            (h - sh) / 2,
            sw,
            sh,
            0,
            0,
            360,
            640,
          );
      }
      paint(
        poster ? playback.span * 0.58 : t,
        crop && player.readyState >= 2 ? crop : undefined,
        poster,
      );
    }
    if (!player.paused && !player.ended) raf = requestAnimationFrame(update);
  }
  const events = [
    "loadeddata",
    "play",
    "playing",
    "pause",
    "seeking",
    "seeked",
    "timeupdate",
    "ended",
  ];
  events.forEach((event) => player.addEventListener(event, update));
  update();
  return () => {
    cancelAnimationFrame(raf);
    events.forEach((event) => player.removeEventListener(event, update));
  };
}

export function HookCanvas({
  editor,
  art,
  value,
  film,
  playback,
  overlay = false,
  preview,
}: {
  art: Art;
  value: string;
  film?: Film;
  editor?: React.MutableRefObject<PaintHook | null>;
  playback?: Playback;
  overlay?: boolean;
  preview?: string;
}) {
  const board = playback && art.sections.length ? art : undefined;
  const layout = editor ? undefined : art.hookLayout;
  const currentLayout = useRef<Layout>({});
  const first = editor ? art.sections[0] : undefined;
  useEffect(() => {
    if (!editor) return;
    currentLayout.current = {
      ...art.hookLayout,
      images: first?.hookOffsets ?? art.hookLayout?.images,
    };
    editor.current?.(currentLayout.current);
  }, [editor, art.hookLayout, first?.hookOffsets]);
  const captionFont = board ? value : undefined;
  value = hookFace(art, value);
  const ref = useRef<HTMLCanvasElement>(null);
  const { animation, color, hook, automatic, hookPhotos, customFont } = art;
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext("2d")!;
    let timer = 0,
      disposed = false,
      unsubscribe: (() => void) | undefined;
    let images: ImageBitmap[] = [];
    let bitmap: ImageBitmap | undefined,
      requested: File | undefined,
      latest = 0;
    const media = new SceneFrames();
    const hasScenes = board?.sections.some((s) => isScene(s.graphic));
    const record = board?.sections.some(
      (s) => s.graphic === "Rewind" || gallery(s.graphic),
    );
    let lastBackground: HTMLCanvasElement | undefined;
    const trackHead =
      isDepth(animation) && typeof OffscreenCanvas !== "undefined"
        ? crownTracker()
        : undefined;
    let framing: StarletFrame | undefined;
    let captions: ((t: number, graphic?: string) => void) | undefined;
    c.clearRect(0, 0, canvas.width, canvas.height);
    const draw = (
      t: number,
      background?: HTMLCanvasElement,
      poster = false,
    ) => {
      if (board && playback && captionFont && playback.boardDuration > 0) {
        c.clearRect(0, 0, canvas.width, canvas.height);
        if (t < 0 || t > playback.boardDuration) return;
        latest = t;
        const parts = locate(board.sections, t, playback.boardDuration);
        const part = parts.find((s) => s.end > t) ?? parts[parts.length - 1];
        if (background) lastBackground = background;
        background ??= lastBackground;
        const tiled = gallery(part.section.graphic);
        void media.load(tiled ? part.section.photos : []).then((changed) => {
          if (changed && !disposed) draw(latest);
        });
        const file = tiled ? undefined : part.section.photos[part.slot];
        if (file !== requested) {
          requested = file;
          bitmap?.close();
          bitmap = undefined;
          if (file)
            void createImageBitmap(file)
              .then((image) => {
                if (disposed || requested !== file) {
                  image.close();
                  return;
                }
                bitmap?.close();
                bitmap = image;
                draw(latest);
              })
              .catch(() => {});
        }
        if (
          !part.index &&
          background &&
          hasPortraitLayout(animation) &&
          typeof OffscreenCanvas !== "undefined"
        ) {
          framing ??= starletFrame(
            faceMeter()(background, 0, 0.5) ?? undefined,
          );
          if (trackHead) framing.crown = trackHead(background, t);
        }
        paintSection(
          c,
          canvas.width,
          canvas.height,
          captionFont,
          board,
          part,
          bitmap,
          playback.track?.settings.captionZone ?? "lower",
          images,
          framing,
          c,
          { cache: media, source: background, time: t },
        );
        c.save();
        const offset = part.section.captionOffset;
        if (offset)
          c.translate(canvas.width * offset.x, canvas.height * offset.y);
        captions?.(t, part.section.graphic);
        c.restore();
        if (record && background && part.section.graphic !== "Rewind")
          media.record(background, t, canvas);
        return;
      }
      if (
        playback &&
        (t < 0 ||
          t >= playback.span ||
          (!playback.label && !isPhotoStyle(animation)))
      ) {
        c.clearRect(0, 0, canvas.width, canvas.height);
        if (t >= 0) captions?.(t);
        return;
      }
      if (
        hasPortraitLayout(animation) &&
        background &&
        !framing &&
        typeof OffscreenCanvas !== "undefined"
      ) {
        framing = starletFrame(faceMeter()(background, 0, 0.5) ?? undefined);
      }
      if (trackHead && background && framing)
        framing.crown = trackHead(background, t);
      const paint = (
        positions: Art["hookLayout"],
        mask?: { ctx: CanvasRenderingContext2D; layer: "top" | "bottom" },
        rest = false,
      ) => {
        const pen = mask?.ctx ?? c,
          w = canvas.width,
          h = canvas.height;
        pen.clearRect(0, 0, w, h);
        if (background && preview && !mask)
          pen.drawImage(background, 0, 0, w, h);
        pen.save();
        if (mask) pen.scale(pen.canvas.width / w, pen.canvas.height / h);
        const offset = first?.textOffset;
        const delta = mask && positions?.[mask.layer];
        const dx = (offset?.x ?? 0) + (delta?.x ?? 0),
          dy = (offset?.y ?? 0) + (delta?.y ?? 0);
        pen.translate(dx * w, dy * h);
        const frame: StarletFrame = playback
          ? { ...framing, span: playback.span }
          : { ...framing };
        if (mask) frame.layer = mask.layer;
        if (frame.crown && (dx || dy))
          frame.crown = {
            ...frame.crown,
            points: frame.crown.points.map(([x, y]) => [x - dx, y - dy]),
          };
        if (editor && !mask && isPhotoStyle(animation)) {
          pen.save();
          pen.translate(-dx * w, -dy * h);
          drawPhotos(
            pen,
            w,
            h,
            animation,
            images,
            rest ? 2.35 : Math.min(t, 2.68),
            3,
            positions?.images,
          );
          pen.restore();
        }
        title(
          pen,
          w,
          h,
          value,
          {
            animation,
            color,
            hook,
            automatic,
            customFont,
            hookLayout: positions,
            sections: [],
          },
          playback && !poster
            ? playback.label
            : preview || hook.trim() || "off script",
          rest
            ? 2.35
            : !playback && hasPortraitLayout(animation)
              ? Math.min(t, 2.68)
              : t,
          first
            ? first.position === "Center"
              ? 0.45
              : first.position === "Bottom"
                ? 0.57
                : 0.255
            : !editor && !film?.source && preview
              ? 0.415
              : overlay
                ? 0.28
                : 0.5,
          0,
          mask || (editor && isPhotoStyle(animation)) ? [] : images,
          frame,
        );
        pen.restore();
      };
      if (editor)
        editor.current = (positions, mask) => {
          if (!mask) currentLayout.current = positions;
          paint(positions, mask, true);
        };
      paint(editor ? currentLayout.current : layout);
    };
    function start() {
      if (disposed) return;
      if (playback?.video.current) {
        if (playback.track?.words.length)
          captions = previewCaptions(c, {
            ...playback.track,
            art: board ?? { animation, color, hook, automatic, sections: [] },
          });
        unsubscribe = followPlayer(
          playback.video.current,
          board
            ? {
                ...playback,
                span: locate(board.sections, 0, playback.boardDuration)[0].end,
              }
            : playback,
          !!hasScenes || hasPortraitLayout(animation),
          draw,
        );
        return;
      }
      if (film) {
        unsubscribe = film.subscribe(draw);
        return;
      }
      const at = performance.now();
      function tick(now: number) {
        const t = Math.max(0, (now - at) / 1000);
        draw(t);
        if (t < (hasPortraitLayout(animation) ? 1.8 : 1.4))
          timer = requestAnimationFrame(tick);
      }
      timer = requestAnimationFrame(tick);
    }
    void Promise.all([
      Promise.allSettled([
        prepareTypeface(value),
        hasScenes && prepareScene(),
        captionFont && prepareTypeface(captionFont),
        prepareHook(animation),
        playback?.track && prepareTypeface(playback.track.draft.style.fonts),
        playback?.track?.draft.style.fonts === "Barlow 700"
          ? prepareTypeface("Fraunces 500 italic")
          : undefined,
      ]),
      decodePhotos(animation, hookPhotos).catch(() => []),
    ]).then(([, result]) => {
      if (disposed) {
        result.forEach((image) => image.close());
        return;
      }
      images = result;
      start();
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(timer);
      unsubscribe?.();
      media.close();
      if (editor) editor.current = null;
      bitmap?.close();
      images.forEach((image) => image.close());
    };
  }, [
    animation,
    color,
    hook,
    automatic,
    hookPhotos,
    customFont,
    board,
    editor,
    first?.position,
    first?.textOffset,
    layout,
    captionFont,
    value,
    overlay,
    preview,
    playback,
    film,
  ]);
  return (
    <canvas
      ref={ref}
      width={720}
      height={overlay ? 1280 : 675}
      className={film && preview ? css.film : overlay ? css.overlay : css.demo}
      aria-label={
        "Hook preview · " + (preview || art.hook.trim() || "off script")
      }
    />
  );
}

type PickProps = Pick<Props, "art" | "value" | "disabled"> & {
  close: () => void;
};
function Picker({
  heading,
  close,
  children,
}: {
  heading: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    d.querySelector<HTMLElement>(
      '[aria-pressed="true"][data-current]',
    )?.scrollIntoView({ block: "nearest" });
    return () => {
      d.close();
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={css.picker}
      aria-label={heading}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const b = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < b.left ||
            e.clientX > b.right ||
            e.clientY < b.top ||
            e.clientY > b.bottom
          )
            close();
        }
      }}
    >
      <div className={css.pickTop}>
        <h2>{heading}</h2>
        <button
          type="button"
          aria-label={
            heading === "Hook motion" ? "Close motions" : "Close fonts"
          }
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function FontGallery({
  captionRole,
  reset,
  art,
  value,
  apply,
  disabled,
  sample,
  edit,
  close,
  film,
  previewText,
}: PickProps &
  Pick<Props, "apply" | "sample" | "edit"> & {
    film?: Film;
    captionRole?: 0 | 1;
    reset: () => void;
    previewText: string;
  }) {
  const captions = captionRole !== undefined;
  const source = useMemo(
    () => (captions ? undefined : film?.fork()),
    [film, captions],
  );
  const [face, set] = useState<Props["value"] | null>(
    !captions && !art.customFont ? null : value,
  );
  const [query, search] = useState("");
  const [filter, group] = useState("All");
  const grid = useRef<HTMLDivElement>(null);
  // Keep the editorial pairings within reach without changing the active preset.
  const featured: readonly string[] = captions
    ? []
    : art.animation === "Masthead"
      ? ["Trio 508 · EB Garamond / Open Sans / Chivo"]
      : art.animation === "Cover Cut"
        ? [
            "Trio 175 · Plus Jakarta Sans / Instrument Serif / Work Sans",
            "Trio 027 · Figtree / Petrona / Work Sans",
          ]
        : [];
  const ordered = [...options, ...basics];
  if (featured.length) {
    const rank = (name: string) =>
      featured.includes(name) ? featured.indexOf(name) : featured.length;
    ordered.sort((a, b) => rank(a) - rank(b));
  }
  const choices = ordered.filter((n) => {
    const members = selection(n);
    return (
      (filter === "All" ||
        (filter === "Trios" ? members.length === 3 : members.length <= 1)) &&
      (n + " " + members.join(" "))
        .toLowerCase()
        .includes(query.toLowerCase().trim())
    );
  });
  const words =
    sample.trim() ||
    (captions ? "Your ideas stand out" : art.hook.trim() || "Your ideas");
  return (
    <Picker heading={captions ? "Caption font" : "Hook font"} close={close}>
      <div className={css.searchRow}>
        <input
          type="search"
          aria-label="Search fonts"
          placeholder="Search fonts or trio number"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            grid.current?.scrollTo(0, 0);
          }}
        />
        <input
          aria-label="Font preview text"
          placeholder={
            captions ? "Try a caption" : art.hook.trim() || "Try sample text"
          }
          value={sample}
          maxLength={60}
          onChange={(e) => edit(e.target.value)}
        />
        <select
          aria-label="Filter presets"
          value={filter}
          onChange={(e) => {
            group(e.target.value);
            grid.current?.scrollTo(0, 0);
          }}
        >
          {["All", "Trios", "Single fonts"].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </div>
      <div
        ref={grid}
        className={css.fontGrid}
        role="group"
        aria-label="Font choices"
      >
        {!captions && filter === "All" && !query && (
          <button
            type="button"
            aria-label="Template fonts"
            aria-pressed={face === null}
            onClick={() => set(null)}
          >
            <span>{motionName(art.animation)}</span>
            <small>Original template fonts</small>
            {face === null && <Check size={16} />}
          </button>
        )}
        {choices.map((n) => (
          <button
            type="button"
            key={n}
            aria-label={n}
            data-current=""
            aria-pressed={face === n}
            onClick={() => set(n)}
          >
            <span style={style(n, captionRole ?? 0)}>{words}</span>
            {!captions && selection(n).length === 3 && (
              <>
                <em style={style(n, 1)}>Behind the scenes</em>
                <span style={style(n, 2)}>CREATOR NOTES</span>
              </>
            )}
            <small>{n}</small>
            {face === n && <Check size={16} />}
          </button>
        ))}
        {!choices.length && (
          <p>No matching fonts. Try another name or filter.</p>
        )}
      </div>
      <div className={css.pickEnd}>
        {captions ? (
          <div
            aria-label="Caption preview"
            style={{
              ...style(face ?? value, captionRole ?? 1),
              background: "#273142",
              color: palettes[art.color][0],
              padding: "12px",
              borderRadius: 8,
              textAlign: "center",
              maxWidth: "38%",
              overflowWrap: "anywhere",
            }}
          >
            {words.slice(0, 48)}
          </div>
        ) : (
          <div
            className={css.mini}
            style={{ width: "clamp(64px, 10vh, 110px)", background: "#354050" }}
          >
            <HookCanvas
              film={source}
              overlay
              value={face ?? "Barlow 700"}
              art={{
                ...art,
                customFont: face !== null,
                hookFont: face ?? undefined,
              }}
              preview={sample.trim() || previewText}
            />
          </div>
        )}
        <span style={{ flex: 1 }}>
          <small>
            {choices.length} {choices.length === 1 ? "option" : "options"} ·
            Selected
          </small>
          {face ?? "Template fonts"}
        </span>
        <button
          disabled={disabled}
          type="button"
          onClick={() => {
            if (face === null) reset();
            else apply(face);
            close();
          }}
        >
          Apply font
        </button>
      </div>
    </Picker>
  );
}
const descriptions: Record<Art["animation"], string> = {
  ...templates,
  ...classic,
  Still: "Show the complete title from the first frame.",
  Rise: "The title floats up into place.",
  Pop: "A quick bounce draws attention to the first line.",
  Typewriter: "The title appears one letter at a time.",
  Slide: "The headline glides in from the left.",
  Fade: "The words fade in softly.",
  Wipe: "Reveal the headline from left to right.",
  Drift: "The text drifts in from above the right edge.",
  Zoom: "The title grows from its center.",
  Settle: "Large type eases back to its final size.",
  Lift: "The headline drops gently into position.",
  Fold: "The letters unfold vertically.",
  Swing: "The title pivots up from a slight angle.",
  Stamp: "Bold type lands with a slight twist.",
  Lines: "Reveal each line in sequence.",
};
function GalleryPreview({
  art,
  value,
  disabled,
  film,
  run,
  label,
  linked,
  choose,
  save,
  children,
}: Pick<Props, "art" | "value" | "disabled"> & {
  film?: Film;
  run: number;
  label: string;
  linked: boolean;
  choose: () => void;
  save: (layout: Layout) => void;
  children: (layout?: Layout) => React.ReactNode;
}) {
  const [live, preview] = useState<Layout>();
  const placement = useHookPlacement(
    art,
    (next) => save(next.hookLayout!),
    disabled,
    { linked, preview },
  );
  return (
    <div
      className={css.portraitSample}
      {...placement.handlers}
      aria-label={"Reposition " + motionName(art.animation)}
      data-moving={placement.held !== null}
      onClick={(e) => {
        if (!disabled && !(e.target as Element).closest("button")) choose();
      }}
    >
      <HookCanvas
        film={film}
        key={run}
        value={value}
        overlay
        preview={label || sampleTitle(art.animation)}
        art={art}
        editor={placement.paint}
      />
      {children(live ?? art.hookLayout)}
    </div>
  );
}
function MotionGallery({
  label,
  film,
  art,
  value,
  disabled,
  close,
  commit,
}: PickProps & {
  label: string;
  film?: Film;
  commit: (
    a: Art["animation"],
    photos: Art["hookPhotos"],
    layout?: Layout,
  ) => void;
}) {
  const [chosen, select] = useState(art.animation);
  const [linked, link] = useState(false);
  const [layouts, setLayouts] = useState<
    Partial<Record<Art["animation"], Layout>>
  >(() => ({
    [art.animation]: art.sections[0]?.hookOffsets
      ? { ...art.hookLayout, images: art.sections[0].hookOffsets }
      : art.hookLayout,
  }));
  const sections = useMemo(
    () =>
      art.sections.map((s, i) =>
        i === 0 && s.hookOffsets ? { ...s, hookOffsets: undefined } : s,
      ),
    [art.sections],
  );
  const [category, group] = useState<"Templates" | "Basics">("Templates");
  const list: readonly Art["animation"][] =
    category === "Templates" ? templateNames : basicMotions;
  const [from, page] = useState(0);
  const [photos, setPhotos] = useState(art.hookPhotos);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const target = useRef<{
    name: keyof typeof placements;
    index: number;
  } | null>(null);
  async function add(
    name: keyof typeof placements,
    index: number,
    files: File[],
  ) {
    if (!files.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = [...(photos ?? [])];
      while (next.length < placements[name].length) next.push(null);
      for (const file of files.slice(0, placements[name].length - index)) {
        if (
          !/^image\/(png|jpeg|webp)$/i.test(file.type) ||
          file.size > 15 * 1024 * 1024
        )
          throw Error();
        const bitmap = await createImageBitmap(file);
        try {
          // Keep a single bounded copy for the three gallery canvases and the worker.
          const ratio = Math.min(
            1,
            1600 / Math.max(bitmap.width, bitmap.height),
          );
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
          canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
          canvas
            .getContext("2d")!
            .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/webp", 0.94),
          );
          if (!blob) throw Error();
          next[index++] = new File(
            [blob],
            "hook-" + index + (blob.type === "image/webp" ? ".webp" : ".png"),
            { type: blob.type },
          );
        } finally {
          bitmap.close();
        }
      }
      setPhotos(next);
      select(name);
      replay((n) => n + 1);
    } catch {
      setError("Choose a readable JPG, PNG or WebP up to 15 MB per image.");
    } finally {
      setBusy(false);
    }
  }
  const [run, replay] = useState(0);
  const gallery = useMemo(() => film?.fork(), [film, run, from, category]);

  return (
    <Picker heading="Hook motion" close={close}>
      <div className={css.motionBar}>
        <div className={css.motionTabs}>
          {(["Templates", "Basics"] as const).map((tab) => {
            const options: readonly Art["animation"][] =
              tab === "Templates" ? templateNames : basicMotions;
            return (
              <button
                type="button"
                key={tab}
                aria-pressed={category === tab}
                onClick={() => {
                  group(tab);
                  page(
                    Math.max(0, Math.floor(options.indexOf(chosen) / 3) * 3),
                  );
                }}
              >
                {tab} · {options.length}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => replay((n) => n + 1)}>
          <RotateCcw size={16} />
          Replay
        </button>
      </div>
      <div className={css.motionBody}>
        <input
          hidden
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          ref={picker}
          onChange={(e) => {
            const t = target.current;
            if (t) void add(t.name, t.index, Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <div className={css.galleryTools}>
          <span>
            Drag text{" "}
            {list.slice(from, from + 3).some(isPhotoStyle)
              ? "or frames. Tap + or drop photos to fill."
              : "to reposition it."}
          </span>
          <button
            type="button"
            aria-pressed={linked}
            onClick={() => link((v) => !v)}
          >
            Move text together
          </button>
          <button
            type="button"
            disabled={!layouts[chosen]}
            onClick={() =>
              setLayouts((prev) => ({ ...prev, [chosen]: undefined }))
            }
          >
            Reset position
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <div
          role="group"
          aria-label="Portrait motion"
          className={css.motionGrid}
        >
          {list.slice(from, from + 3).map((animation) => (
            <div
              key={animation}
              className={css.motionCard}
              data-chosen={chosen === animation}
            >
              <GalleryPreview
                film={gallery}
                run={run}
                value={value}
                label={label}
                linked={linked}
                disabled={busy || disabled}
                art={{
                  ...art,
                  animation,
                  sections,
                  hookPhotos: photos,
                  hookLayout: layouts[animation],
                  customFont: animation === art.animation && !!art.customFont,
                }}
                choose={() => {
                  select(animation);
                  replay((n) => n + 1);
                }}
                save={(layout) => {
                  select(animation);
                  setLayouts((prev) => ({ ...prev, [animation]: layout }));
                }}
              >
                {(layout) =>
                  isPhotoStyle(animation) &&
                  placements[animation].map(([x, y, w, h], i) => {
                    const id = animation + i;
                    const filled = !!photos?.[i];
                    return (
                      <div
                        key={id}
                        className={css.dropFrame}
                        data-hover={hover === id}
                        style={{
                          left:
                            x / 10.8 +
                            (layout?.images?.[i]?.x ?? 0) * 100 +
                            "%",
                          top:
                            y / 19.2 +
                            (layout?.images?.[i]?.y ?? 0) * 100 +
                            "%",
                          width: w / 10.8 + "%",
                          height: h / 19.2 + "%",
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setHover(id);
                        }}
                        onDragLeave={() => setHover("")}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setHover("");
                          void add(
                            animation,
                            i,
                            Array.from(e.dataTransfer.files),
                          );
                        }}
                      >
                        <button
                          type="button"
                          aria-label={
                            (filled ? "Replace" : "Add") +
                            " photo " +
                            (i + 1) +
                            " in " +
                            motionName(animation)
                          }
                          disabled={busy}
                          data-filled={filled}
                          data-frame={i}
                          onClick={() => {
                            target.current = { name: animation, index: i };
                            picker.current?.click();
                          }}
                        >
                          {filled
                            ? null
                            : placements[animation].length > 2
                              ? "+" + (i + 1)
                              : "+"}
                        </button>
                        {filled && (
                          <button
                            type="button"
                            aria-label={
                              "Remove photo " +
                              (i + 1) +
                              " in " +
                              motionName(animation)
                            }
                            disabled={busy}
                            onClick={() => {
                              setPhotos(
                                (photos ?? []).map((file, j) =>
                                  i === j ? null : file,
                                ),
                              );
                              replay((n) => n + 1);
                              setError("");
                            }}
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    );
                  })
                }
              </GalleryPreview>
              <button
                type="button"
                aria-label={motionName(animation)}
                aria-pressed={chosen === animation}
                onClick={() => {
                  select(animation);
                  replay((n) => n + 1);
                }}
              >
                {motionName(animation)}
                {chosen === animation && <Check size={15} />}
              </button>
            </div>
          ))}
        </div>
        <div className={css.motionPages}>
          <button
            type="button"
            disabled={from === 0}
            aria-label="Previous hook motions"
            onClick={() => page(from - 3)}
          >
            <ChevronLeft size={18} />
          </button>
          <span aria-live="polite">
            {from + 1} – {Math.min(from + 3, list.length)} of {list.length}
          </span>
          <button
            type="button"
            disabled={from + 3 >= list.length}
            aria-label="Next hook motions"
            onClick={() => page(from + 3)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className={css.pickEnd}>
        <span>
          <strong>{motionName(chosen)}</strong>
          <small>{descriptions[chosen]}</small>
        </span>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => {
            commit(
              chosen,
              isPhotoStyle(chosen) ? photos : art.hookPhotos,
              layouts[chosen],
            );
            close();
          }}
        >
          Done
        </button>
      </div>
    </Picker>
  );
}
