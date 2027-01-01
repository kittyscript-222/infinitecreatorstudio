"use client";
import {
  type Recommendation,
  type ReferenceStyle,
  editorialPlan,
  editorialStyle,
  analyzeReel,
  applyPrompt,
  parsePrompt,
} from "@/lib/reference-reel";
import {
  guidance,
  styles,
  SceneFrames,
  gallery,
  prepareScene,
  isScene,
} from "@/lib/storyboard-motion";
import { useEffect, useRef, useState } from "react";
import {
  hookFace,
  makeSections,
  locate,
  movements,
  motifs,
  paintSection,
  type Section,
  type Art,
} from "@/lib/reel-art";
import { prepareHook } from "@/lib/hook-templates";
import { decodePhotos, isPhotoStyle, placements } from "@/lib/tiered-hooks";
import { previewCaptions, type CaptionTrack } from "@/lib/reel-captions";
import type { Shot, Source } from "@/lib/rough-cut";
import type { Offset } from "@/lib/reel-art";
import { canvasTypeface, prepareTypeface } from "@/lib/typefaces";
import type { ArtProps } from "./art-controls";
import css from "./storyboard.module.css";

function Photo({ file }: { file: File }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    let active = true;
    c.clearRect(0, 0, 92, 84);
    void createImageBitmap(file, { resizeWidth: 128 })
      .then((image) => {
        if (active) {
          const scale = Math.max(92 / image.width, 84 / image.height);
          const w = image.width * scale,
            h = image.height * scale;
          c.drawImage(image, (92 - w) / 2, (84 - h) / 2, w, h);
        }
        image.close();
      })
      .catch(() => {
        if (active) c.fillText("Photo", 10, 44);
      });
    return () => {
      active = false;
    };
  }, [file]);
  return <canvas ref={ref} width={92} height={84} aria-label={file.name} />;
}
type Footage = {
  track?: CaptionTrack;
  shots: readonly Shot[];
  sources: readonly Source[];
  focus: number;
};
type Layer = "text" | "caption" | "image" | number;
type Box = { left: number; top: number; width: number; height: number };
const zero = { x: 0, y: 0 };
function offsets(list: Offset[] | undefined, index: number, point: Offset) {
  const next = [...(list ?? [])];
  while (next.length <= index) next.push(zero);
  next[index] = point;
  return next;
}
function bounds(ctx: CanvasRenderingContext2D): Box | undefined {
  const { width, height } = ctx.canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  let x0 = width,
    y0 = height,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < height; y += 3)
    for (let x = 0; x < width; x += 3) {
      if (data[4 * (y * width + x) + 3] < 48) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  if (x1 < 0) return;
  return {
    left: x0 / width,
    top: y0 / height,
    width: (x1 - x0 + 3) / width,
    height: (y1 - y0 + 3) / height,
  };
}
function BoardPreview({
  media,
  art,
  value,
  time,
  total,
  playing,
  patch,
  add,
  disabled,
  track,
  shots,
  sources,
  focus,
}: Footage & {
  media: SceneFrames;
  art: Art;
  value: string;
  time: number;
  total: number;
  playing: boolean;
  disabled: boolean;
  patch: (change: Partial<Section>) => void;
  add: (files: File[]) => Promise<void>;
}) {
  const video = useRef<HTMLVideoElement>(null);
  let local = time;
  const shot =
    shots.find((s) => {
      if (local < s.length) return true;
      local -= s.length;
      return false;
    }) ?? shots.at(-1);
  const src = shot && sources[shot.source]?.url;
  const at = shot
    ? shot.start +
      Math.min(shot.length - 0.001, time >= total ? shot.length : local)
    : 0;
  useEffect(() => {
    const v = video.current;
    if (!v || !src) return;
    function seek() {
      if (v && Math.abs(v.currentTime - at) > 0.035)
        v.currentTime = Math.max(0, at);
    }
    if (v.readyState) seek();
    else v.addEventListener("loadedmetadata", seek);
    return () => v.removeEventListener("loadedmetadata", seek);
  }, [src, at]);
  const textCanvas = useRef<HTMLCanvasElement>(null),
    captionCanvas = useRef<HTMLCanvasElement>(null);
  const [selected, choose] = useState<Layer>("text");
  const opening =
    art.sections[0] && time < locate(art.sections, time, total)[0].end;
  const [frames, setFrames] = useState<ImageBitmap[]>([]);
  const [dragging, setDragging] = useState(false);
  const targets = useRef(new Map<Layer, Box>());
  const grab = useRef<{
    id: number;
    key: Layer;
    left: number;
    top: number;
    origin: Offset;
    box: Box;
  } | null>(null);
  useEffect(() => {
    if (!opening) return;
    let live = true,
      images: ImageBitmap[] = [];
    void decodePhotos(art.animation, art.hookPhotos)
      .then((result) => {
        images = result;
        if (live) setFrames(result);
        else result.forEach((b) => b.close());
      })
      .catch(() => {
        if (live) setFrames([]);
      });
    return () => {
      live = false;
      images.forEach((b) => b.close());
    };
  }, [art.animation, art.hookPhotos, opening]);

  const ref = useRef<HTMLCanvasElement>(null);
  const current = locate(art.sections, time, total);
  const part = current.find((p) => p.end > time) ?? current[current.length - 1];

  const [, refresh] = useState(0);
  const tiled = gallery(part.section.graphic);
  const special = isScene(part.section.graphic);
  useEffect(() => () => media.close(), [media]);
  useEffect(() => {
    let live = true;
    void media.load(tiled ? part.section.photos : []).then((changed) => {
      if (changed && live) refresh((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [media, tiled, part.section.photos]);
  useEffect(() => {
    if (special) void prepareScene().then(() => refresh((n) => n + 1));
  }, [special]);
  const file = tiled ? undefined : part.section.photos[part.slot];
  const [picture, setPicture] = useState<{ file: File; image: ImageBitmap }>();
  const openingFont = hookFace(art, value);
  const [loaded, loadedFont] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.all([
      prepareTypeface(value),
      prepareTypeface(openingFont),
      prepareHook(art.animation),
    ])
      .then(() => {
        if (active) loadedFont(value + art.animation + openingFont);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [value, art.animation, openingFont]);
  useEffect(() => {
    if (!file) return;
    let gone = false;
    let image: ImageBitmap | undefined;
    void createImageBitmap(file)
      .then((b) => {
        if (gone) b.close();
        else {
          image = b;
          setPicture({ file, image: b });
        }
      })
      .catch(() => {});
    return () => {
      gone = true;
      image?.close();
    };
  }, [file]);
  const s = part.section;
  const photo = s.photoOffsets?.[part.slot];
  const scale = photo?.scale ?? 1;
  const locked = disabled || playing;
  const hookOffsets = s.hookOffsets ?? art.hookLayout?.images;
  const hookBoxes =
    !special && !part.index && isPhotoStyle(art.animation)
      ? placements[art.animation]
      : [];
  const layers = new Map<Layer, string>([
    ["text", part.index ? "Text" : "Hook"],
    ["caption", "Caption"],
  ]);
  hookBoxes.forEach((_, j) => {
    if (art.hookPhotos?.[j]) layers.set(j, "Hook photo " + (j + 1));
  });
  if (file) layers.set("image", "Image " + (part.slot + 1));
  const active = layers.has(selected) ? selected : "text";
  const offset = (key: Layer) =>
    (key === "text"
      ? s.textOffset
      : key === "caption"
        ? s.captionOffset
        : key === "image"
          ? photo
          : hookOffsets?.[key]) ?? zero;
  function place(key: Layer, point: Offset, size = scale) {
    if (key === "text") patch({ textOffset: point });
    else if (key === "caption") patch({ captionOffset: point });
    else if (key === "image") {
      const next = [...(s.photoOffsets ?? [])];
      while (next.length <= part.slot) next.push(zero);
      next[part.slot] = { ...point, scale: size };
      patch({ photoOffsets: next });
    } else patch({ hookOffsets: offsets(hookOffsets, key, point) });
  }
  function shift(key: Layer, origin: Offset, b: Box, x: number, y: number) {
    if (key === "text" || key === "caption") {
      x = Math.max(-b.left, Math.min(1 - b.left - b.width, x));
      y = Math.max(-b.top, Math.min(1 - b.top - b.height, y));
    }
    const clamp = (a: number) => Math.min(1, Math.max(-1, a));
    place(key, {
      x: clamp(
        origin.x +
          Math.max(
            -b.left - Math.max(0, b.width - 0.08),
            Math.min(1 - b.left - 0.08, x),
          ),
      ),
      y: clamp(
        origin.y +
          Math.max(
            -b.top - Math.max(0, b.height - 0.05),
            Math.min(1 - b.top - 0.05, y),
          ),
      ),
    });
  }
  useEffect(() => {
    const ctx = ref.current?.getContext("2d"),
      text = textCanvas.current?.getContext("2d", { willReadFrequently: true }),
      caption = captionCanvas.current?.getContext("2d", {
        willReadFrequently: true,
      });
    if (!ctx || !text || !caption) return;
    for (const c of [ctx, text, caption]) c.clearRect(0, 0, 540, 960);
    const boxes = targets.current;
    boxes.clear();
    if (file)
      boxes.set("image", {
        left: (1 - scale) / 2 + (photo?.x ?? 0),
        top: (1 - scale) / 2 + (photo?.y ?? 0),
        width: scale,
        height: scale,
      });
    hookBoxes.forEach(([x, y, w, h], j) => {
      if (art.hookPhotos?.[j])
        boxes.set(j, {
          left: x / 1080 + (hookOffsets?.[j]?.x ?? 0),
          top: y / 1920 + (hookOffsets?.[j]?.y ?? 0),
          width: w / 1080,
          height: h / 1920,
        });
    });
    const span = part.end - part.begin;
    const still = Math.min(2, span * 0.85);
    const preview =
      playing || special
        ? part
        : {
            ...part,
            elapsed: still,
            p: s.photos.length
              ? (part.slot + 0.5) / s.photos.length
              : Math.min(0.5, span * 0.42),
          };
    const image =
      picture?.file === file && picture?.image.width
        ? picture.image
        : undefined;
    paintSection(
      ctx,
      540,
      960,
      value,
      art,
      preview,
      image,
      track?.settings.captionZone ?? "lower",
      frames,
      undefined,
      text,
      { cache: media, source: video.current, focus: focus / 100, time },
    );
    if (
      playing &&
      video.current &&
      s.graphic !== "Rewind" &&
      art.sections.some((x) => gallery(x.graphic) || x.graphic === "Rewind")
    ) {
      const base = media.snapshot(video.current, focus / 100);
      if (base) media.record(base, time, ctx.canvas, text.canvas);
    }
    if (
      !special &&
      !playing &&
      !s.text.trim() &&
      (part.index || !art.hook.trim())
    ) {
      text.save();
      text.translate(
        540 * (s.textOffset?.x ?? 0),
        960 * (s.textOffset?.y ?? 0),
      );
      text.fillStyle = "white";
      text.textAlign = "center";
      text.font = "600 36px sans-serif";
      text.fillText(
        part.index ? "Section text" : "Opening hook",
        270,
        960 *
          (s.position === "Top"
            ? 0.255
            : s.position === "Bottom"
              ? 0.57
              : 0.45),
      );
      text.restore();
    }
    caption.save();
    caption.translate(
      (s.captionOffset?.x ?? 0) * 540,
      (s.captionOffset?.y ?? 0) * 960,
    );
    if (track?.words.length) {
      const draw = previewCaptions(caption, { ...track, art });
      const nearby = track.words.find(
        (word) => word.end > time && word.start < part.end,
      );
      draw(
        !playing && nearby ? Math.max(time, nearby.start + 0.001) : time,
        s.graphic,
      );
    }
    if (!playing && !bounds(caption)) {
      caption.fillStyle = "white";
      caption.textAlign = "center";
      caption.font = canvasTypeface(value, 32, "600 32px sans-serif", 1);
      caption.fillText(
        "Caption preview",
        270,
        960 *
          (track?.settings.captionZone === "upper"
            ? 0.19
            : track?.settings.captionZone === "middle"
              ? 0.5
              : 0.755),
      );
    }
    caption.restore();
    if (playing) return;
    for (const [key, layer] of [
      ["text", text],
      ["caption", caption],
    ] as const) {
      const b = bounds(layer);
      if (b) boxes.set(key, b);
    }
    const box = boxes.get(active);
    if (box) {
      caption.save();
      caption.lineWidth = 2.5;
      caption.strokeStyle = dragging ? "#ffecb0" : "#ffffffce";
      caption.setLineDash([8, 6]);
      caption.strokeRect(
        Math.max(2, box.left * 540 - 7),
        Math.max(2, box.top * 960 - 7),
        Math.min(535, box.width * 540 + 14),
        Math.min(955, box.height * 960 + 14),
      );
      caption.restore();
    }
  }, [
    active,
    media,
    special,
    focus,
    art,
    dragging,
    file,
    frames,
    hookBoxes,
    hookOffsets,
    loaded,
    part,
    photo,
    picture,
    playing,
    s,
    scale,
    time,
    track,
    value,
  ]);
  const end = () => {
    grab.current = null;
    setDragging(false);
  };
  return (
    <>
      <div
        className={css.stage}
        data-locked={locked}
        data-dragging={dragging}
        role="group"
        aria-label="Storyboard placement"
        tabIndex={locked ? -1 : 0}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!locked) void add(Array.from(e.dataTransfer.files));
        }}
        onPointerDown={(e) => {
          if (locked || !e.isPrimary || e.button !== 0) return;
          const el = e.currentTarget,
            r = el.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width,
            y = (e.clientY - r.top) / r.height;
          const hits = [...targets.current.entries()]
            .reverse()
            .filter(
              ([, b]) =>
                x >= b.left - 0.025 &&
                x <= b.left + b.width + 0.025 &&
                y >= b.top - 0.02 &&
                y <= b.top + b.height + 0.02,
            );
          const hit =
            hits.find(([key]) => key === active && key !== "image") ?? hits[0];
          if (!hit) return;
          const [key, box] = hit;
          el.focus({ preventScroll: true });
          el.setPointerCapture(e.pointerId);
          grab.current = {
            id: e.pointerId,
            key,
            box,
            origin: offset(key),
            left: e.clientX,
            top: e.clientY,
          };
          choose(key);
          setDragging(true);
        }}
        onPointerMove={(e) => {
          const d = grab.current;
          if (locked || !d || e.pointerId !== d.id) return;
          const r = e.currentTarget.getBoundingClientRect();
          shift(
            d.key,
            d.origin,
            d.box,
            (e.clientX - d.left) / r.width,
            (e.clientY - d.top) / r.height,
          );
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onKeyDown={(e) => {
          if (
            locked ||
            !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
          )
            return;
          e.preventDefault();
          const n = e.shiftKey ? 20 : 4,
            b = targets.current.get(active);
          if (b)
            shift(
              active,
              offset(active),
              b,
              e.key === "ArrowLeft"
                ? -n / 540
                : e.key === "ArrowRight"
                  ? n / 540
                  : 0,
              e.key === "ArrowUp"
                ? -n / 960
                : e.key === "ArrowDown"
                  ? n / 960
                  : 0,
            );
        }}
      >
        {src && (
          <video
            ref={video}
            onLoadedData={() => refresh((n) => n + 1)}
            onSeeked={() => {
              if (!playing) refresh((n) => n + 1);
            }}
            src={src}
            muted
            playsInline
            preload="auto"
            style={{ objectPosition: focus + "% center" }}
          />
        )}
        <canvas
          ref={ref}
          width={540}
          height={960}
          aria-label="Storyboard preview"
        />
        <canvas ref={textCanvas} width={540} height={960} aria-hidden="true" />
        <canvas
          ref={captionCanvas}
          width={540}
          height={960}
          aria-hidden="true"
        />
      </div>
      {!playing && (
        <>
          <div className={css.layers} aria-label="Move a layer" role="group">
            {[...layers].map(([key, name]) => (
              <button
                type="button"
                key={key}
                aria-pressed={active === key}
                onClick={(e) => {
                  choose(key);
                  e.currentTarget.parentElement?.previousElementSibling?.scrollIntoView(
                    { block: "nearest" },
                  );
                  ref.current?.parentElement?.focus({ preventScroll: true });
                }}
              >
                {name}
              </button>
            ))}
            <button
              type="button"
              aria-label={"Reset " + layers.get(active) + " position"}
              onClick={() => place(active, zero)}
            >
              Reset
            </button>
          </div>
          {file && (
            <label className={css.size}>
              Image size · {Math.round(scale * 100)}%
              <input
                type="range"
                min={15}
                max={100}
                value={Math.round(scale * 100)}
                onChange={(e) => {
                  choose("image");
                  const n = +e.target.value / 100,
                    limit = (1 + n) / 2 - 0.08;
                  const bound = (v: number) =>
                    Math.min(limit, Math.max(-limit, v));
                  place(
                    "image",
                    { x: bound(photo?.x ?? 0), y: bound(photo?.y ?? 0) },
                    n,
                  );
                }}
              />
            </label>
          )}
          <small>
            Drag to position or use arrow keys. Sample text won’t export.
          </small>
        </>
      )}
    </>
  );
}

function move<T>(a: T[], i: number, j: number) {
  const next = [...a];
  next.splice(j, 0, ...next.splice(i, 1));
  return next;
}
export type ReelReference = {
  prompt: string;
  example: string;
  style: ReferenceStyle;
  original?: { style: Recommendation; prompt: string };
};
export function ReferencePanel({
  current,
  update,
  disabled,
  apply,
  review,
  active,
  speech,
  addCaptions,
}: {
  current?: ReelReference;
  update: (next: ReelReference | undefined) => void;
  disabled: boolean;
  apply: (style: ReferenceStyle, prompt?: string) => boolean;
  speech: boolean;
  addCaptions: () => void;
  review: () => void;
  active: boolean;
}) {
  const [error, fail] = useState("");
  const { example, prompt, style } = current ?? {
    example: "",
    prompt: "",
    style: undefined,
  };
  const [link, setLink] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const reader = useRef<AbortController | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const intake = useRef<HTMLDetailsElement>(null);
  useEffect(
    () => () => {
      reader.current?.abort();
      reader.current = null;
    },
    [],
  );
  function stopReading() {
    reader.current?.abort();
    reader.current = null;
    setProgress(null);
  }
  async function reference(input?: File | string) {
    const file = typeof input === "string" ? input.trim() : input;
    if (!file || disabled || reader.current) return;
    if (
      typeof file !== "string" &&
      file.type &&
      !file.type.startsWith("video/")
    ) {
      fail("Choose a video file for the reference.");
      return;
    }
    if (
      prompt.trim() &&
      !window.confirm(
        "Replace the current reference prompt with a new analysis?",
      )
    )
      return;

    fail("");
    setProgress(typeof file === "string" ? -1 : 0);
    const controller = new AbortController();
    reader.current = controller;
    try {
      let video: File;
      if (typeof file === "string") {
        const response = await fetch("/api/reel-reference", {
          method: "POST",
          headers: { "x-reel-reference": "1", "Content-Type": "text/plain" },
          body: file,
          signal: controller.signal,
        });
        if (
          !response.ok ||
          !response.headers.get("content-type")?.startsWith("video/")
        ) {
          throw Error(
            response.status === 400
              ? "Paste a public Instagram Reel link, such as https://www.instagram.com/reel/…"
              : response.status === 413
                ? "This video exceeds the 80 MB link limit. Choose the file instead."
                : response.status === 429
                  ? "Too many requests. Wait a minute and try again."
                  : "Studio couldn’t read this Reel from Instagram. Check that it’s public or use a video file instead.",
          );
        }
        const blob = await response.blob();
        video = new File([blob], "Instagram Reel", { type: blob.type });
        setProgress(0);
      } else video = file;
      let suggestion: Recommendation | undefined;
      let lemon = false;
      const result = await analyzeReel(
        video,
        controller.signal,
        setProgress,
        (v, accent) => {
          lemon = accent;
          suggestion = v;
        },
      );
      if (!controller.signal.aborted && suggestion) {
        // The reviewed example has a curated alternative to the automatic analysis.
        const reviewed =
          lemon ||
          (typeof file === "string" && /\/Dd6ue5FRZU2\/?(?:[?#]|$)/.test(file));
        update({
          original: { style: suggestion, prompt: result },
          prompt: reviewed ? editorialPlan(result) : result,
          style: reviewed ? { ...suggestion, ...editorialStyle } : suggestion,
          example:
            typeof file === "string"
              ? "Instagram Reel · " +
                file.split(/[?#]/)[0].split("/").filter(Boolean).at(-1)
              : file.name,
        });
        if (typeof file !== "string") setLink("");
      }
    } catch (err) {
      if (!controller.signal.aborted)
        fail(
          err instanceof Error ? err.message : "Try another reference video.",
        );
    } finally {
      if (reader.current === controller) {
        reader.current = null;
        setProgress(null);
      }
    }
  }
  return (
    <details
      ref={intake}
      open
      className={css.intake}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
        if (intake.current) intake.current.open = true;
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        if (disabled || reader.current) return;
        const url =
          e.dataTransfer
            .getData("text/uri-list")
            .split(/\r?\n/)
            .find((s) => s && !s.startsWith("#")) ||
          e.dataTransfer.getData("text/plain");
        if (e.dataTransfer.files.length)
          void reference(e.dataTransfer.files[0]);
        else if (url) {
          setLink(url);
          void reference(url);
        }
      }}
      data-over={over}
    >
      <summary>
        Reference reel{" "}
        <span>
          {style
            ? active
              ? "Style applied"
              : style.beats + " sections"
            : "Optional"}
        </span>
      </summary>
      <div className={css.referenceBody}>
        <div className={css.intakeHead}>
          <label htmlFor="reference-link">Public Instagram link</label>
          <input
            type="file"
            hidden
            disabled={disabled || progress !== null}
            accept="video/*"
            ref={picker}
            aria-label="Choose reference reel"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              void reference(file);
            }}
          />
          <button
            type="button"
            disabled={disabled || progress !== null}
            className={css.fileAction}
            onClick={() => picker.current?.click()}
          >
            Upload video
          </button>
        </div>
        <div className={css.linkRow}>
          <input
            id="reference-link"
            type="url"
            inputMode="url"
            aria-label="Public Instagram Reel link"
            autoComplete="off"
            maxLength={2048}
            disabled={disabled || progress !== null}
            placeholder="Paste a Reel link"
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              fail("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void reference(link);
              }
            }}
          />
          {progress === null ? (
            <button
              type="button"
              disabled={disabled || !link.trim()}
              onClick={() => void reference(link)}
            >
              Analyze
            </button>
          ) : (
            <button type="button" className="secondary" onClick={stopReading}>
              Cancel
            </button>
          )}
        </div>
        <small role="status">
          {progress !== null
            ? progress < 0
              ? "Loading public Reel…"
              : "Analyzing frames · " + progress + "%"
            : example || "Or drop a reference video here."}
        </small>
        {error && <small role="alert">{error}</small>}
        {style && progress === null && (
          <div className={css.suggestion}>
            {current?.original && (
              <label>
                Suggested treatment
                <select
                  disabled={disabled}
                  value={style.palette === "Lemon light" ? "cards" : "auto"}
                  onChange={(e) => {
                    const original = current.original!;
                    const cards = e.target.value === "cards";
                    if (
                      prompt !==
                        (cards
                          ? original.prompt
                          : editorialPlan(original.prompt)) &&
                      !window.confirm(
                        "Replace your edited prompt with this treatment?",
                      )
                    )
                      return;
                    update({
                      ...current,
                      style: cards
                        ? { ...original.style, ...editorialStyle }
                        : original.style,
                      prompt: cards
                        ? editorialPlan(original.prompt)
                        : original.prompt,
                    });
                  }}
                >
                  <option value="auto">Automatic analysis</option>
                  <option value="cards">
                    Editorial cards · white + yellow italic
                  </option>
                </select>
              </label>
            )}
            <small>
              Timing fits your footage.{" "}
              {style.palette === "Lemon light"
                ? "Cards use your photos or recent frames. The style is approximate."
                : ""}
            </small>
            {!speech && (
              <button
                type="button"
                disabled={disabled}
                className="secondary"
                onClick={addCaptions}
              >
                Set up speech captions
              </button>
            )}
            <span>
              {style.font.split(" · ").at(-1)?.split(" / ")[0]} ·{" "}
              {style.palette} · {style.animation}
            </span>
            <small>
              {style.beats} reference{" "}
              {style.beats === 1 ? "section" : "sections"} ·{" "}
              {style.seconds.toFixed(1)}s average
            </small>
            <div className={css.row}>
              <button
                type="button"
                disabled={disabled || !prompt.trim()}
                onClick={() => {
                  try {
                    fail("");
                    if (apply(style, prompt)) {
                      if (intake.current) intake.current.open = false;
                      review();
                    }
                  } catch (err) {
                    fail(
                      err instanceof Error
                        ? err.message
                        : "Check the reference prompt.",
                    );
                  }
                }}
              >
                Apply style & storyboard
              </button>
              <button
                className="secondary"
                type="button"
                disabled={active || disabled}
                onClick={() => {
                  if (apply(style) && intake.current)
                    intake.current.open = false;
                }}
              >
                {active ? "Style applied" : "Style only"}
              </button>
              <button type="button" className="secondary" onClick={review}>
                Review storyboard
              </button>
              <button
                type="button"
                className={css.fileAction}
                disabled={disabled}
                onClick={() => {
                  setLink("");
                  update(undefined);
                  fail("");
                }}
              >
                Remove
              </button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

export default function Storyboard({
  art,
  changeArt,
  reference,
  updateReference,
  value,
  disabled,
  seconds,
  brief,
  transcript,
  track,
  shots,
  sources,
  focus,
}: ArtProps &
  Footage & {
    reference?: ReelReference;
    updateReference: (r: ReelReference | undefined) => void;
    seconds: number;
    brief: string;
    transcript: () => string;
  }) {
  // The preview remounts per section to reset its drag handles. Keep rewind frames across cuts.
  const [media] = useState(() => new SceneFrames());
  const { prompt, example } = reference ?? { prompt: "", example: "" };
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setCopied(false);
  }, [prompt]);
  const [script, write] = useState("");
  const [error, fail] = useState("");
  const [pending, busy] = useState(false);
  const [fraction, setFraction] = useState(0),
    [playing, play] = useState(false);
  const { sections } = art,
    total = Math.max(0.25, seconds);
  const time = fraction * total;
  function seek(seconds: number) {
    setFraction(Math.min(1, (seconds + 1e-8) / total));
  }
  const parts = locate(sections, Math.min(time, total), total);
  const active = parts.find((p) => p.end > time) ?? parts.at(-1);
  const i = active?.index ?? 0,
    section = sections[i];
  const strip = useRef<HTMLDivElement>(null);
  const setup = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const row = strip.current,
      card = row?.children[i] as HTMLElement | undefined;
    if (!row || !card) return;
    const a = row.getBoundingClientRect(),
      b = card.getBoundingClientRect();
    if (b.left < a.left || b.right > a.right)
      row.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }, [i, sections.length]);
  const weight = sections.reduce((sum, item) => sum + item.duration, 0);
  const position = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let frame = 0,
      last = performance.now();
    const tick = (now: number) => {
      position.current = Math.min(
        total,
        position.current + (now - last) / 1000,
      );
      last = now;
      setFraction(position.current / total);
      if (position.current >= total) play(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, total]);
  function jump(t: number) {
    play(false);
    seek(t);
  }
  function save(next: Section[], index: number) {
    if (setup.current) setup.current.open = !next.length;
    changeArt({ ...art, sections: next });
    jump(locate(next, 0, total)[index]?.begin ?? 0);
    fail("");
  }
  function patch(changes: Partial<Section>) {
    changeArt({
      ...art,
      sections: sections.map((s, j) => (i === j ? { ...s, ...changes } : s)),
    });
  }
  function reorder(j: number, k: number) {
    const positions = section.photos.map(
      (_, n) => section.photoOffsets?.[n] ?? zero,
    );
    patch({
      photos: move(section.photos, j, k),
      photoOffsets: move(positions, j, k),
    });
  }
  function generate() {
    try {
      if (prompt.trim()) {
        parsePrompt(prompt);
        const input = script.trim() || (!sections.length ? brief : "");
        const source =
          art.hook.trim() && input && !input.startsWith(art.hook.trim())
            ? art.hook.trim() + "\n" + input
            : input;
        let base: Section[];
        try {
          base = makeSections(source, total, sections);
        } catch {
          fail(
            "Your script exceeds 20 sections. Shorten the outline before applying the reference.",
          );
          return;
        }
        const minimum = Math.max(
          sections.length,
          base.reduce((last, s, i) => (s.text.trim() ? i + 1 : last), 0),
        );
        const next = applyPrompt(prompt, base, minimum);
        if (
          sections.length &&
          !window.confirm(
            "Apply reference timing, text placement, photo motion and graphics? Your photos stay in order. A new script replaces section text.",
          )
        )
          return;
        save(next, 0);
        return;
      }
      const body = script.trim() || transcript().trim() || brief;
      const source =
        art.hook.trim() && body && !body.startsWith(art.hook.trim())
          ? art.hook.trim() + "\n" + body
          : body;
      if (
        sections.length &&
        !window.confirm(
          "Regenerate section text? Existing photos and motion choices will stay in their sections.",
        )
      )
        return;
      const next = makeSections(source, total, sections);
      save(next, 0);
    } catch (err) {
      if (prompt.trim() && err instanceof Error) {
        fail(err.message);
        return;
      }
      fail("Use up to 20 short lines, each under 91 characters.");
    }
  }
  async function add(files: File[]) {
    if (!files.length) return;
    if (section.photos.length + files.length > 5) {
      fail(
        "Each section holds five images. Choose up to " +
          (5 - section.photos.length) +
          " more.",
      );
      return;
    }
    busy(true);
    play(false);
    try {
      for (const file of files) {
        if (
          !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          file.size > 16000000
        )
          throw Error();
        const im = await createImageBitmap(file);
        const pixels = im.width * im.height;
        im.close();
        if (pixels > 32000000) throw Error();
      }
      patch({ photos: [...section.photos, ...files] });
      fail("");
      jump(active!.begin);
    } catch {
      fail(
        "Use readable JPG, PNG or WebP photos under 16 MB and 32 megapixels each.",
      );
    } finally {
      busy(false);
    }
  }
  return (
    <fieldset className={css.board} disabled={disabled || pending}>
      <legend className={css.hidden}>Storyboard</legend>
      <details
        key={sections.length ? "edit" : "new"}
        ref={setup}
        open={!sections.length}
        className={css.setup}
      >
        <summary>
          {sections.length
            ? reference
              ? "Script, reference & regeneration"
              : "Script & regeneration"
            : "Create storyboard"}
        </summary>
        <div className={css.fields}>
          {reference && (
            <div className={css.reference}>
              <label>
                Storyboard prompt
                <textarea
                  rows={Math.min(7, Math.max(3, prompt.split("\n").length))}

                  value={prompt}
                  onChange={(e) => {
                    updateReference({ ...reference, prompt: e.target.value });
                    setCopied(false);
                    fail("");
                  }}
                  spellCheck={false}
                />
              </label>
              <small>
                Each line sets timing, text placement, photo motion and a
                suggested graphic. Edit the values using the editor’s option
                names. Timing scales to your footage.
              </small>
              <div className={css.row}>
                <button
                  type="button"
                  className="secondary"
                  disabled={!prompt.trim()}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(prompt);
                      setCopied(true);
                    } catch {
                      fail("Select the prompt text and copy it manually.");
                    }
                  }}
                >
                  {copied ? "Copied" : "Copy prompt"}
                </button>
                <button
                  type="button"
                  className="secondary"

                  onClick={() => {
                    updateReference(undefined);
                    fail("");
                  }}
                >
                  Remove reference
                </button>
              </div>
            </div>
          )}
          <label>
            Script or outline {example ? "(optional)" : ""}
            <textarea
              rows={3}
              maxLength={1800}
              value={script}
              onChange={(e) => write(e.target.value)}
              placeholder={
                example
                  ? "Optional titles, one per section. Your timed captions stay separate."
                  : "One line per section, or use the current transcript or editing brief."
              }
            />
          </label>
          <div className={css.row}>
            <button type="button" onClick={generate}>
              {sections.length
                ? "Regenerate storyboard"
                : "Generate storyboard"}
            </button>
            <small>
              {prompt.trim()
                ? "Uses your own words and footage. Extra script lines split longer beats."
                : "Starts with five sections. Timing scales to your cut."}
            </small>
          </div>
        </div>
      </details>
      {error && <p role="alert">{error}</p>}
      {section && active && (
        <>
          <div className={css.nav}>
            <div>
              <strong>
                Section {i + 1} of {sections.length}
              </strong>{" "}
              <small>
                {active.begin.toFixed(1)}–{active.end.toFixed(1)}s
              </small>
            </div>
            <div className={css.row}>
              <button
                type="button"
                className="secondary"
                aria-label="Previous section"
                disabled={!i}
                onClick={() => jump(parts[i - 1].begin)}
              >
                ←
              </button>
              <button
                type="button"
                className="secondary"
                aria-label="Next section"
                disabled={i === sections.length - 1}
                onClick={() => jump(parts[i + 1].begin)}
              >
                →
              </button>
            </div>
          </div>
          <div
            ref={strip}
            className={css.strip}
            role="group"
            aria-label="Jump to section"
          >
            {parts.map(({ index, begin, section: s }) => (
              <button
                key={index}
                type="button"
                aria-pressed={i === index}
                onClick={() => jump(begin)}
              >
                <span>
                  <b>{String(index + 1).padStart(2, "0")}</b>{" "}
                  {(index === 0 && art.hook.trim()) ||
                    s.text ||
                    (index === 0
                      ? "Hook"
                      : index === sections.length - 1
                        ? "Close"
                        : sections.length === 5
                          ? ["Hook", "Setup", "Story", "Reveal"][index]
                          : undefined) ||
                    "Section"}
                </span>
                <small>
                  {begin.toFixed(1)}s
                  {s.graphic !== "None" ? " · " + s.graphic : ""}
                  {s.photos.length
                    ? " · " +
                      s.photos.length +
                      (s.photos.length === 1 ? " photo" : " photos")
                    : ""}
                </small>
              </button>
            ))}
          </div>
          <div className={css.work}>
            <div className={css.player}>
              <div className={css.transport}>
                {" "}
                <button
                  aria-label={playing ? "Pause storyboard" : "Play storyboard"}
                  type="button"
                  onClick={() => {
                    position.current = time >= total ? 0 : time;
                    play(!playing);
                  }}
                >
                  {playing ? "Pause" : "Play"}
                </button>
                <input
                  type="range"
                  min={0}
                  max={total}
                  step={0.01}
                  aria-label="Storyboard playhead"
                  value={Math.min(time, total)}
                  onChange={(e) => jump(+e.target.value)}
                />
                <small>
                  {Math.min(total, time).toFixed(1)} / {total.toFixed(1)}s
                </small>
              </div>{" "}
              <BoardPreview
                media={media}
                key={i}
                {...{ patch, add, track, shots, sources, focus }}
                disabled={disabled || pending}
                playing={playing}
                art={art}
                value={value}
                time={time}
                total={total}
              />
            </div>
            <div className={css.fields}>
              {" "}
              <fieldset disabled={playing} className={css.fields}>
                <label>
                  {!i && art.hook.trim() ? "Opening hook" : "On-screen text"}
                  <textarea
                    rows={2}
                    maxLength={90}
                    placeholder="Add a title over your footage (optional)"
                    value={!i && art.hook.trim() ? art.hook : section.text}
                    onChange={(e) => {
                      if (!i && art.hook.trim())
                        changeArt({ ...art, hook: e.target.value });
                      else patch({ text: e.target.value });
                    }}
                  />
                </label>
                <div className={css.pair}>
                  <label>
                    Text placement
                    <select
                      value={section.position}
                      onChange={(e) =>
                        patch({
                          textOffset: undefined,
                          position: e.target.value as Section["position"],
                        })
                      }
                    >
                      {["Top", "Center", "Bottom"].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Section length
                    <select
                      value={section.duration}
                      onChange={(e) =>
                        save(
                          sections.map((s, j) =>
                            i === j ? { ...s, duration: +e.target.value } : s,
                          ),
                          i,
                        )
                      }
                    >
                      {[
                        ...new Set([
                          0.5,
                          1,
                          1.5,
                          2,
                          3,
                          4,
                          5,
                          6,
                          8,
                          10,
                          15,
                          20,
                          section.duration,
                        ]),
                      ]
                        .sort((a, b) => a - b)
                        .map((n) => (
                          <option key={n} value={n}>
                            {(
                              (total * n) /
                              (weight - section.duration + n)
                            ).toFixed(1)}
                            s · {n}×
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Image motion
                    <select
                      value={section.motion}
                      onChange={(e) =>
                        patch({ motion: e.target.value as Section["motion"] })
                      }
                    >
                      {movements.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Motion graphic
                    <select
                      value={section.graphic}
                      onChange={(e) => {
                        patch({
                          graphic: e.target.value as Section["graphic"],
                          ...(isScene(e.target.value) &&
                          !isScene(section.graphic) &&
                          !section.textOffset
                            ? { position: "Top" as const }
                            : {}),
                        });
                        jump(
                          active.begin +
                            (e.target.value === "Rewind" ? 0.7 : 0.48) *
                              (active.end - active.begin),
                        );
                      }}
                    >
                      <optgroup label="Reel effects">
                        {styles.map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </optgroup>
                      <optgroup label="Basics">
                        {motifs
                          .filter((n) => !isScene(n))
                          .map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                      </optgroup>
                    </select>
                  </label>
                </div>
                <small>
                  Changing the length adjusts the other sections to keep your
                  reel at {total.toFixed(1)}s.
                </small>
                {isScene(section.graphic) && (
                  <small>{guidance(section.graphic)}</small>
                )}
                <label
                  className={css.drop}
                  data-full={section.photos.length === 5}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!playing && !pending && !disabled)
                      void add(Array.from(e.dataTransfer.files));
                  }}
                >
                  <span>
                    {pending
                      ? "Checking photos…"
                      : section.photos.length === 5
                        ? "All photo slots filled"
                        : "+ Add or drop photos"}{" "}
                    · {section.photos.length}/5
                  </span>
                  <small>
                    {gallery(section.graphic)
                      ? "Photos fill the tiles in order."
                      : section.photos.length
                        ? "Photos play in order."
                        : "Leave empty to show your video."}
                  </small>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={section.photos.length === 5}
                    onChange={(e) => {
                      void add(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                </label>

                {section.photos.map((file, j) => (
                  <div className={css.photo} key={j}>
                    <button
                      type="button"
                      className="secondary"
                      aria-label={"Show image " + (j + 1)}
                      onClick={() =>
                        jump(
                          active.begin +
                            ((j + 0.5) * (active.end - active.begin)) /
                              section.photos.length,
                        )
                      }
                    >
                      <Photo file={file} />
                    </button>
                    <span>{file.name}</span>
                    <button
                      className="secondary"
                      type="button"
                      disabled={!j}
                      aria-label={"Move image " + (j + 1) + " earlier"}
                      onClick={() => reorder(j, j - 1)}
                    >
                      ↑
                    </button>
                    <button
                      className="secondary"
                      type="button"
                      disabled={j === section.photos.length - 1}
                      aria-label={"Move image " + (j + 1) + " later"}
                      onClick={() => reorder(j, j + 1)}
                    >
                      ↓
                    </button>
                    <button
                      className="secondary"
                      type="button"
                      aria-label={"Remove image " + (j + 1)}
                      onClick={() =>
                        patch({
                          photoOffsets: section.photoOffsets?.filter(
                            (_, n) => n !== j,
                          ),
                          photos: section.photos.filter((_, n) => n !== j),
                        })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
                <div className={css.actions}>
                  {" "}
                  <button
                    type="button"
                    className="secondary"
                    disabled={sections.length >= 20}
                    onClick={() =>
                      save(
                        [
                          ...sections.slice(0, i + 1),
                          {
                            ...section,
                            text: "",
                            photos: [],
                            photoOffsets: undefined,
                            hookOffsets: undefined,
                            textOffset: undefined,
                            captionOffset: undefined,
                          },
                          ...sections.slice(i + 1),
                        ],
                        i + 1,
                      )
                    }
                  >
                    + Add section
                  </button>
                  <details className={css.manage}>
                    <summary>Move or remove section</summary>
                    <div className={css.row}>
                      <button
                        className="secondary"
                        type="button"
                        disabled={!i}
                        onClick={() => save(move(sections, i, i - 1), i - 1)}
                      >
                        Move earlier
                      </button>
                      <button
                        className="secondary"
                        type="button"
                        disabled={i === sections.length - 1}
                        onClick={() => save(move(sections, i, i + 1), i + 1)}
                      >
                        Move later
                      </button>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              "Remove this section and its photos?",
                            )
                          )
                            save(
                              sections.filter((_, j) => j !== i),
                              Math.max(0, i - 1),
                            );
                        }}
                      >
                        Remove section
                      </button>
                    </div>
                  </details>
                </div>
              </fieldset>
            </div>
          </div>
          <div className={css.footer}>
            <small>
              {shots.length
                ? "Preview edits includes your timed captions."
                : "Add footage to render."}{" "}
              Backups include your storyboard and photos.
            </small>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                if (
                  window.confirm(
                    "Clear the storyboard and its photos? Your video and captions will stay.",
                  )
                )
                  save([], 0);
              }}
            >
              Clear storyboard
            </button>
          </div>
        </>
      )}
    </fieldset>
  );
}
