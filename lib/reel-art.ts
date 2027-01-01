import {
  styles,
  isScene,
  scene,
  SceneFrames,
  gallery,
} from "./storyboard-motion";
import { isPhotoStyle, drawPhotos } from "./tiered-hooks";
import type { StarletFrame } from "./starlet";
import {
  templateNames,
  hookPhrases,
  hookRole,
  composeHook,
  isTemplate,
  type Frame,
} from "./hook-templates";
import { z } from "zod";
import { canvasTypeface, selection, typefaces } from "./typefaces";

export const palettes = {
  "Studio white": ["#ffffff", "#1a1f29", "#cee1fa"],
  "Lemon light": ["#ffffff", "#171717", "#fff2a1"],
  Champagne: ["#fffaf1", "#382a1c", "#ffe6b6"],
  Espresso: ["#fff4e3", "#3c2723", "#efbc94"],
  "Blue hour": ["#edf6ff", "#172c47", "#99c8ff"],
  Rose: ["#fff0ef", "#502638", "#ffadc3"],
  Butter: ["#fff1ae", "#29261d", "#ffffff"],
  "Ink on paper": ["#201d1b", "#faf6ee", "#69432e"],
} as const;
export const basicMotions = [
  "Still",
  "Rise",
  "Pop",
  "Typewriter",
  "Slide",
  "Fade",
  "Wipe",
  "Drift",
  "Zoom",
  "Settle",
  "Lift",
  "Fold",
  "Swing",
  "Stamp",
  "Lines",
] as const;
export const animations = [...basicMotions, ...templateNames] as const;
export const motifs = [
  "None",
  "Underline",
  "Orbit",
  "Progress",
  "Frame",
  "Counter",
  "Sparkle",
  ...styles,
] as const;
export const movements = [
  "Still",
  "Zoom in",
  "Pull back",
  "Pan left",
  "Pan right",
] as const;
const offset = z.object({
  x: z.number().min(-1).max(1),
  y: z.number().min(-1).max(1),
});
export type Offset = z.infer<typeof offset>;
export const sectionSchema = z.object({
  text: z.string().max(90),
  duration: z.number().min(0.5).max(60),
  motion: z.enum(movements),
  graphic: z.enum(motifs),
  position: z.enum(["Top", "Center", "Bottom"]),
  textOffset: offset.optional(),
  captionOffset: offset.optional(),
  photoOffsets: z
    .array(offset.extend({ scale: z.number().min(0.15).max(1).optional() }))
    .max(5)
    .optional(),
  hookOffsets: z.array(offset).max(5).optional(),
  photos: z.array(z.custom<File>((v) => v instanceof File)).max(5),
});
export type Section = z.infer<typeof sectionSchema>;
export const artSchema = z.object({
  editorialCards: z.boolean().optional(),
  automatic: z.boolean().optional(),
  customFont: z.boolean().optional(),
  hookFont: z.enum(typefaces).optional(),
  hookLayout: z
    .object({
      top: offset.optional(),
      bottom: offset.optional(),
      images: z.array(offset).max(5).optional(),
    })
    .optional(),
  color: z.enum(palettesKeys()),
  animation: z.enum(animations),
  hookPhotos: z
    .array(z.custom<File>((v) => v instanceof File).nullable())
    .max(5)
    .optional(),
  hook: z.string().max(90),
  sections: z.array(sectionSchema).max(20),
});
function palettesKeys() {
  return Object.keys(palettes) as (keyof typeof palettes)[];
}
export type Art = z.infer<typeof artSchema>;
// Older projects with an explicit override shared the caption font.
export function hookFace<T extends string>(art: Art, caption: T) {
  return art.customFont ? (art.hookFont ?? caption) : "Barlow 700";
}
export const initialArt: Art = {
  color: "Studio white",
  animation: "Still",
  hook: "",
  sections: [],
};
export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export function title(
  c: Pen,
  w: number,
  h: number,
  face: string,
  art: Art,
  text: string,
  time: number,
  y: number,
  role: 0 | 1 = 0,
  frames: readonly Frame[] = [],
  starlet?: StarletFrame,
) {
  if (!text.trim() && !isPhotoStyle(art.animation)) return;
  // Translate the whole animated pass so masks, wipes and ornaments travel with their text.
  if (!role && art.hookLayout && !starlet?.layer) {
    const yPosition = y;
    const photo = isPhotoStyle(art.animation);
    if (isPhotoStyle(art.animation) && frames.length)
      drawPhotos(
        c,
        w,
        h,
        art.animation,
        frames,
        time,
        starlet?.span,
        art.hookLayout.images,
      );
    for (const layer of ["top", "bottom"] as const) {
      const { x, y } = art.hookLayout[layer] ?? { x: 0, y: 0 };
      const crown = starlet?.crown;
      c.save();
      c.translate(w * x, h * y);
      title(
        c,
        w,
        h,
        face,
        art,
        text,
        time,
        yPosition,
        role,
        photo ? [] : frames,
        {
          ...starlet,
          layer,
          crown:
            crown && (x || y)
              ? {
                  ...crown,
                  points: crown.points.map(([a, b]) => [a - x, b - y]),
                }
              : crown,
        },
      );
      c.restore();
    }
    return;
  }
  if (isTemplate(art.animation)) {
    // A template owns its typesetting. Caption fonts stay independent when browsing.
    if (art.customFont === false) face = "Barlow 700";
    return composeHook(
      c,
      w,
      h,
      face,
      art.animation,
      palettes[art.color],
      text,
      time,
      y,
      frames,
      art.customFont || (face !== "Barlow 700" && art.animation !== "Starlet")
        ? { ...starlet, fontOverride: face }
        : starlet,
    );
  }
  const p = Math.max(
      0,
      Math.min(
        time /
          (art.automatic && art.animation === "Fade"
            ? 0.2
            : art.animation === "Typewriter"
              ? 0.95
              : 0.48),
        1,
      ),
    ),
    e = 1 - (1 - p) ** 3;
  const [ink, paper] = palettes[art.color];
  c.save();
  c.translate(w / 2, h * y);
  const unit = Math.min(w, h * 0.84);
  const enter = 1 - e;
  switch (art.animation) {
    case "Wipe":
      c.beginPath();
      c.rect(-w * 0.5, -h * 0.5, w * e, h);
      c.clip();
      break;
    case "Drift":
      c.translate(w * 0.13 * enter, -h * 0.025 * enter);
      break;
    case "Zoom":
      c.scale(e, e);
      break;
    case "Settle":
      c.scale(1 + 0.25 * enter, 1 + 0.25 * enter);
      break;
    case "Lift":
      c.translate(0, -unit * 0.12 * enter);
      break;
    case "Fold":
      c.scale(1, e);
      break;
    case "Swing":
      c.rotate(-enter * 0.22);
      c.translate(0, unit * 0.12 * enter);
      break;
    case "Stamp":
      c.rotate(0.08 * enter);
      c.scale(1 + 0.65 * enter, 1 + 0.65 * enter);
      break;
  }
  if (art.animation === "Pop") {
    const k = 1 - 0.34 * (1 - e) + 0.08 * Math.sin(Math.PI * p);
    c.scale(k, k);
  }
  if (art.animation === "Slide") c.translate(-w * 0.25 * (1 - e), 0);
  if (art.animation === "Rise") c.translate(0, unit * 0.1 * (1 - e));
  if (!["Typewriter", "Still"].includes(art.animation)) c.globalAlpha *= e;
  let size = unit * (role === 0 ? 0.123 : 0.086);
  let lines: string[] = [];
  const trio = role === 0 && selection(face).length === 3;
  if (trio) lines = hookPhrases(text);
  for (let i = 0; !trio && i < 18; i++) {
    c.font = canvasTypeface(
      face,
      size,
      "bold " +
        size +
        "px " +
        (face === "Serif"
          ? "serif"
          : face === "Mono"
            ? "monospace"
            : "sans-serif"),
      role,
    );
    lines = [""];
    for (const word of text.trim().split(/\s+/)) {
      const previous = lines.at(-1)!;
      const next = previous ? previous + " " + word : word;
      if (previous && c.measureText(next).width > w * 0.83) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    if (lines.length <= 3 && lines.length * size * 1.07 < h * 0.34) break;
    size *= 0.91;
  }
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = ink;
  c.shadowColor = paper + "ad";
  c.shadowBlur = size * 0.15;
  c.shadowOffsetY = size * 0.035;
  let budget = Math.floor(p * Array.from(lines.join("")).length);
  lines.forEach((line, i) => {
    if (trio) {
      const slot = hookRole(i, lines.length, time);
      const px = size * (slot === 2 ? 0.56 : slot === 1 ? 0.88 : 1);
      c.font = canvasTypeface(face, px, "bold " + px + "px sans-serif", slot);
      const measured = c.measureText(line).width;
      if (measured > w * 0.84)
        c.font = canvasTypeface(
          face,
          Math.max(px * 0.52, (px * w * 0.84) / measured),
          "bold " + px + "px sans-serif",
          slot,
        );
    }
    const chars = Array.from(line);
    const shown =
      art.animation === "Typewriter"
        ? chars.slice(0, Math.max(0, budget)).join("")
        : line;
    budget -= chars.length;
    if (
      starlet?.layer &&
      starlet.layer !== (i < Math.ceil(lines.length / 2) ? "top" : "bottom")
    )
      return;
    const lineIn =
      art.animation === "Lines" ||
      (trio && art.animation !== "Still" && art.animation !== "Typewriter")
        ? Math.min(1, Math.max(0, (time - i * 0.16) / 0.26))
        : 1;
    c.save();
    c.globalAlpha *= lineIn;
    const cy =
      (i - (lines.length - 1) / 2) * size * 1.09 + size * 0.44 * (1 - lineIn);
    if (art.color === "Ink on paper") {
      c.fillStyle = paper + "eb";
      c.fillRect(
        -Math.min(w * 0.44, c.measureText(line).width / 2 + size * 0.15),
        cy - size * 0.54,
        Math.min(w * 0.88, c.measureText(line).width + size * 0.3),
        size * 1.08,
      );
      c.fillStyle = ink;
    }
    c.fillText(shown, 0, cy, w * 0.85);
    c.restore();
  });
  c.restore();
}

export function artKey(a?: Art) {
  return (
    a &&
    JSON.stringify(a, (_, v) =>
      typeof File !== "undefined" && v instanceof File
        ? [v.name, v.lastModified, v.size]
        : v,
    )
  );
}
export function makeSections(
  script: string,
  seconds: number,
  previous: Section[] = [],
) {
  const parts = script
    .trim()
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const lines: string[] = [];
  for (const part of parts) {
    let rest = part;
    while (rest.length > 90) {
      const n = rest.lastIndexOf(" ", 90);
      const end = n < 1 ? 90 : n;
      lines.push(rest.slice(0, end));
      rest = rest.slice(end).trim();
    }
    if (rest) lines.push(rest);
  }
  if (lines.length > 20)
    throw Error("Use up to 20 sections of 90 characters each.");
  const count = Math.max(previous.length, lines.length, 5);
  return Array.from({ length: count }, (_, i): Section => ({
    duration:
      previous[i]?.duration ??
      Math.max(0.5, Math.min(60, Math.round((seconds / count) * 10) / 10)),
    graphic: previous[i]?.graphic ?? motifs[[1, 0, 2, 3, 4][i % 5]],
    motion: previous[i]?.motion ?? movements[1 + (i % 4)],
    position: previous[i]?.position ?? (i ? "Center" : "Top"),
    text: lines[i] ?? previous[i]?.text ?? "",
    textOffset: previous[i]?.textOffset,
    captionOffset: previous[i]?.captionOffset,
    photoOffsets: previous[i]?.photoOffsets,
    hookOffsets: previous[i]?.hookOffsets,
    photos: previous[i]?.photos ?? [],
  }));
}
export function locate(sections: Section[], t: number, total: number) {
  const span = sections.reduce((n, s) => n + s.duration, 0);
  let at = 0;
  return sections.map((s, i) => {
    const begin = at;
    at += (s.duration / span) * total;
    const elapsed = Math.max(0, t - begin);
    const p = Math.min(0.999999, elapsed / (at - begin));
    return {
      section: s,
      index: i,
      begin,
      end: at,
      elapsed,
      p,
      slot: Math.floor(p * s.photos.length),
    };
  });
}
export function paintSection(
  c: Pen,
  w: number,
  h: number,
  face: string,
  art: Art,
  part: ReturnType<typeof locate>[number],
  image?: ImageBitmap,
  zone = "lower",
  frames: readonly Frame[] = [],
  starlet?: StarletFrame,
  textPen: Pen = c,
  media?: {
    cache: SceneFrames;
    source?: HTMLCanvasElement | OffscreenCanvas | HTMLVideoElement | null;
    focus?: number;
    time: number;
  },
) {
  const { section: s, index, p, elapsed } = part;
  const u = p * s.photos.length - part.slot;
  c.save();
  const special = isScene(s.graphic);
  const source =
    (special || (art.editorialCards && !image && s.motion !== "Still")) &&
    media?.source
      ? media.cache.snapshot(media.source, media.focus ?? 0.5)
      : undefined;
  if (
    art.editorialCards &&
    source &&
    !special &&
    !image &&
    s.motion !== "Still"
  ) {
    const a = p * p * (3 - 2 * p);
    const zoom =
      s.motion === "Zoom in" ? a : s.motion === "Pull back" ? 1 - a : 1;
    const x =
      s.motion === "Pan left" ? a : s.motion === "Pan right" ? 1 - a : 0.5;
    c.drawImage(
      source,
      -w * 0.105 * zoom * x,
      -h * 0.105 * zoom * 0.36,
      w * (1 + 0.105 * zoom),
      h * (1 + 0.105 * zoom),
    );
  }
  if (
    image &&
    !gallery(s.graphic) &&
    !["New room", "Rip the screen", "Out of my phone"].includes(s.graphic)
  ) {
    const photo = s.photoOffsets?.[part.slot];
    const size = photo?.scale ?? 1;
    c.save();
    c.translate(
      w * ((photo?.x ?? 0) + (1 - size) / 2),
      h * ((photo?.y ?? 0) + (1 - size) / 2),
    );
    c.scale(size, size);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    const amount =
      s.motion === "Zoom in"
        ? u
        : s.motion === "Pull back"
          ? 1 - u
          : s.motion === "Still"
            ? 0
            : 1;
    const scale =
      Math.max(w / image.width, h / image.height) * (1 + 0.14 * amount);
    const iw = image.width * scale,
      ih = image.height * scale;
    const align =
      s.motion === "Pan left" ? u : s.motion === "Pan right" ? 1 - u : 0.5;
    c.drawImage(image, (w - iw) * align, (h - ih) / 2, iw, ih);
    if (s.text || (!index && art.hook)) {
      const grad = c.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#0004");
      grad.addColorStop(0.6, "#0002");
      grad.addColorStop(1, "#0006");
      c.fillStyle = grad;
      c.fillRect(0, 0, w, h);
    }
    c.restore();
  }
  if (isScene(s.graphic)) {
    c.restore();
    const words = !index ? art.hook.trim() || s.text : s.text;
    scene(
      c,
      textPen,
      w,
      h,
      s,
      s.graphic,
      words,
      p,
      media?.time ?? elapsed,
      palettes[art.color],
      media?.cache ?? new SceneFrames(),
      source,
      image,
      art.customFont ? hookFace(art, face) : undefined,
    );
    return;
  }
  const dx = s.textOffset?.x ?? 0,
    dy = s.textOffset?.y ?? 0;
  if (s.graphic === "Underline" || s.graphic === "Orbit")
    c.translate(dx * w, dy * h);
  const y =
    s.position === "Top"
      ? zone === "upper"
        ? 0.61
        : 0.255
      : s.position === "Bottom"
        ? zone === "lower"
          ? 0.57
          : 0.72
        : 0.45;
  const unit = Math.min(w, h),
    k = Math.min(1, p * 4);
  c.lineWidth = unit * 0.006;
  c.lineCap = "round";
  c.strokeStyle = c.fillStyle = palettes[art.color][2];
  c.shadowColor = "#0005";
  c.shadowBlur = unit * 0.008;
  c.beginPath();
  switch (s.graphic) {
    case "Underline":
      c.moveTo(w * 0.3, h * y + unit * 0.14);
      c.lineTo(w * (0.3 + 0.4 * k), h * y + unit * 0.14);
      break;
    case "Orbit":
      c.ellipse(
        w / 2,
        h * y,
        unit * 0.42,
        unit * 0.17,
        -0.1,
        -0.9,
        -0.9 + k * 2 * Math.PI,
      );
      break;
    case "Frame":
      c.lineWidth = unit * 0.003;
      c.strokeRect(w * 0.06, h * 0.09, w * 0.88 * k, h * 0.8);
      break;
    case "Progress":
      c.fillRect(0.1 * w, h * 0.115, 0.8 * w * p, unit * 0.009);
      break;
    case "Counter":
      c.font = canvasTypeface(
        face,
        unit * 0.06,
        "bold " + unit * 0.06 + "px sans-serif",
        2,
      );
      c.globalAlpha = k;
      c.fillText(String(index + 1).padStart(2, "0"), w * 0.09, h * 0.135);
      break;
    case "Sparkle":
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + p,
          r = unit * (0.023 + 0.015 * Math.sin(2 * Math.PI * p));
        c.moveTo(0.83 * w, 0.16 * h);
        c.lineTo(0.83 * w + r * Math.cos(a), 0.16 * h + r * Math.sin(a));
      }
      break;
  }
  c.stroke();
  c.restore();
  const words = index === 0 ? art.hook.trim() || s.text : s.text;
  const photoHook = !index && isPhotoStyle(art.animation);
  const clock = photoHook ? elapsed : Math.max(elapsed, p * 2);
  if (!index && isPhotoStyle(art.animation)) {
    drawPhotos(
      c,
      w,
      h,
      art.animation,
      frames,
      clock,
      part.end - part.begin,
      s.hookOffsets ?? art.hookLayout?.images,
    );
  }
  textPen.save();
  textPen.translate(dx * w, dy * h);
  const crown = image ? undefined : starlet?.crown;
  title(
    textPen,
    w,
    h,
    index ? face : hookFace(art, face),
    index ? { ...art, animation: "Fade" } : art,
    words,
    clock,
    y,
    index ? 1 : 0,
    photoHook ? [] : image ? [image] : frames,
    {
      ...starlet,
      crown:
        crown && (dx || dy)
          ? { ...crown, points: crown.points.map(([x, y]) => [x - dx, y - dy]) }
          : crown,
      span: part.end - part.begin,
    },
  );
  textPen.restore();
}
