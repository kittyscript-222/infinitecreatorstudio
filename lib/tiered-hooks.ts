import { isDepth } from "./depth-hooks";
import type { Pen } from "./reel-art";
import { prepareStarlet, type StarletFrame } from "./starlet";
import { selection, canvasTypeface, prepareTypeface } from "./typefaces";

export const photoStyles = {
  "Flash Five":
    "Five photos pop in one at a time around the speaker. Drop all five into the first frame or fill each spot.",
  "Still Life": "A wide photograph opens beneath a serif headline.",
  "Double Take": "Two portraits slide in on either side of the speaker.",
  "Contact Sheet": "Three photographs appear in sequence below the title.",
} as const;
type PhotoStyle = keyof typeof photoStyles;
type Box = readonly [number, number, number, number];
// Shared portrait coordinates for the actual render and the gallery hit targets.
export const placements: Record<PhotoStyle, readonly Box[]> = {
  "Flash Five": [
    [46, 774, 268, 347],
    [763, 728, 268, 347],
    [51, 1158, 268, 347],
    [755, 1245, 268, 347],
    [405, 1340, 268, 347],
  ],
  "Still Life": [[215, 1390, 650, 352]],
  "Double Take": [
    [52, 537, 264, 365],
    [764, 537, 264, 365],
  ],
  "Contact Sheet": [
    [89, 1400, 290, 320],
    [395, 1400, 290, 320],
    [701, 1400, 290, 320],
  ],
};
export function isPhotoStyle(name: string): name is PhotoStyle {
  return Object.hasOwn(placements, name);
}
export async function decodePhotos(name: string, files?: (File | null)[]) {
  const images: ImageBitmap[] = [];
  if (!isPhotoStyle(name)) return images;
  try {
    for (let i = 0; i < placements[name].length; i++) {
      const file = files?.[i];
      if (file) images[i] = await createImageBitmap(file);
    }
    return images;
  } catch (error) {
    images.forEach((image) => image.close());
    throw error;
  }
}
export function photoType(name: PhotoStyle) {
  return name === "Double Take" ? "Front Page" : "Silk & Ink";
}
export function drawPhotos(
  c: Pen,
  w: number,
  h: number,
  name: PhotoStyle,
  frames: readonly (HTMLCanvasElement | OffscreenCanvas | ImageBitmap)[],
  t: number,
  span = 3,
) {
  if (span <= 0 || t >= span) return;
  const u = Math.min(w / 1080, h / 1920);
  c.save();
  c.translate((w - 1080 * u) / 2, (h - 1920 * u) / 2);
  c.scale(u, u);
  placements[name].forEach(([x, y, width, height], i) => {
    const img = frames[i];
    if (!img) return;
    const flash = name === "Flash Five";
    const elapsed =
      t / Math.min(1, span / 2.2) - (flash ? 0.32 + i * 0.27 : 0.21 + i * 0.14);
    if (elapsed <= 0) return;
    const p = 1 - Math.pow(1 - Math.min(1, elapsed / (flash ? 0.22 : 0.52)), 4);
    c.save();
    c.globalAlpha *= Math.min(1, (span - t) / 0.22, p * 2);
    if (flash) {
      const zoom =
        1 -
        0.21 * (1 - p) +
        0.038 * Math.sin(Math.PI * Math.min(1, elapsed / 0.26));
      c.translate(x + width / 2, y + height / 2);
      c.scale(zoom, zoom);
      c.translate(-x - width / 2, -y - height / 2);
      c.drawImage(
        img,
        Math.max(0, (img.width - (img.height * width) / height) / 2),
        Math.max(0, (img.height - (img.width * height) / width) / 2),
        Math.min(img.width, (img.height * width) / height),
        Math.min(img.height, (img.width * height) / width),
        x,
        y,
        width,
        height,
      );
      c.restore();
      return;
    }
    if (name === "Double Take") x += (i ? 1 : -1) * 110 * (1 - p);
    if (name === "Contact Sheet") y += 76 * (1 - p);
    c.beginPath();
    c.rect(x, y, width, name === "Still Life" ? height * p : height);
    c.clip();
    c.fillStyle = "#fffcf5";
    c.fillRect(x, y, width, height);
    const scale =
      Math.max((width - 10) / img.width, (height - 10) / img.height) *
      (1 + 0.06 * (1 - p));
    const sw = (width - 10) / scale,
      sh = (height - 10) / scale;
    c.drawImage(
      img,
      (img.width - sw) / 2,
      (img.height - sh) / 2,
      sw,
      sh,
      x + 5,
      y + 5,
      width - 10,
      height - 10,
    );
    c.restore();
  });
  c.restore();
}
export const tiered = {
  "Silk & Ink":
    "A fine byline opens into a high-contrast serif title and a sweeping italic close.",
  "Front Page":
    "Tight sans lettering and an oversized italic phrase cut in on alternating edges.",
} as const;
type Layout = keyof typeof tiered;
export function isTiered(name: string): name is Layout {
  return Object.hasOwn(tiered, name);
}
export function hasPortraitLayout(name?: string) {
  return (
    name === "Starlet" ||
    (!!name && (isDepth(name) || isTiered(name) || isPhotoStyle(name)))
  );
}
const defaults = {
  "Silk & Ink": ["ReelDisplay", "Instrument Serif 400 italic", "Work Sans 400"],
  "Front Page": ["Barlow 700", "Newsreader 500 italic", "Figtree 600"],
};
export function prepareTiered(name: Layout) {
  return Promise.all(
    defaults[name].map((face) =>
      face === "ReelDisplay" ? prepareStarlet() : prepareTypeface(face),
    ),
  );
}

// Choose breaks at phrase boundaries. Prefer keeping connectors and
// measurements together when the title length permits.
function groups(words: string[]) {
  const n = words.length;
  const breaks = words
    .map((_, i) => i)
    .filter(
      (i) =>
        !i ||
        !(
          /\d$/.test(words[i - 1]) &&
          /^(%|days?|years?|months?|hours?|minutes?|seconds?|million|thousand|kg|miles?)$/i.test(
            words[i],
          )
        ),
    );
  if (breaks.length <= 4) return breaks;
  const cost = (i: number, target: number) => {
    const prev = words[i - 1];
    return (
      Math.abs(i - target) +
      (/^(the|an?|your|and|of|in|on|my|to|for|i|we|you|our|with|by|is|be|at|can|it|i['’]m)$/i.test(
        prev,
      )
        ? 1.7
        : 0) -
      (/[.,!?]$/.test(prev) ? 0.8 : 0)
    );
  };
  function best(options: number[], fraction: number) {
    return options.reduce((a, b) =>
      cost(a, n * fraction) <= cost(b, n * fraction) ? a : b,
    );
  }
  const mid = best(breaks.slice(2, -1), 0.52);
  const first = best(
    breaks.filter((i) => i > 0 && i < mid),
    0.23,
  );
  const last = best(
    breaks.filter((i) => i > mid),
    0.81,
  );
  return [0, first, mid, last];
}
export function drawTiered(
  c: Pen,
  w: number,
  h: number,
  style: Layout,
  font: string,
  colors: readonly string[],
  text: string,
  t: number,
  frame: StarletFrame & { photoRow?: boolean } = {},
) {
  const span = frame.span ?? 3;
  if (t >= span || span <= 0) return;
  const words = text.trim().split(/\s+/),
    starts = groups(words);
  const rows = starts.map((start, i) =>
    words.slice(start, starts[i + 1]).join(" "),
  );
  const n = rows.length,
    silk = style === "Silk & Ink";
  const selected = selection(font),
    faces = selected.length === 3 ? selected : defaults[style];
  const [ink, , accent] = colors;
  const rate = Math.min(1, span / 2.2);
  const unit = Math.min(w / 1080, h / 1920);
  const ease = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 4;
  const hero = n >= 3 ? 1 : 0,
    lower = hero + 1;
  function elapsed(i: number) {
    const beats = silk ? [0, 0.17, 0.59, 0.79] : [0, 0.13, 0.52, 0.68];
    const cue = frame.ticks?.[starts[i]];
    return (t - Math.min(span * 0.56, cue ?? beats[i] * rate)) / rate;
  }
  c.save();
  c.translate(w / 2, (h - 1920 * unit) / 2);
  c.scale(unit, unit);
  c.globalAlpha *= ease((span - t) / 0.26);
  const upper = frame.high ? 212 : 303;
  const middle = Math.min(
    frame.photoRow ? 1170 : 1240,
    Math.max(1110, (frame.chin ?? 0) * 1920 + 191),
  );

  // Fit the actual ink box, including italic overhangs. A uniform scale
  // preserves the type designer's proportions at every title length.
  function setLine(
    i: number,
    role: number,
    maxWidth: number,
    maxHeight: number,
    spacing: number,
    cap = false,
  ) {
    const slot =
      selected.length !== 3
        ? role
        : n === 1
          ? t / rate < 0.55
            ? 2
            : t / rate < 0.86
              ? 1
              : 0
          : n === 2 && i === 0 && t / rate < 0.62
            ? 2
            : role;
    const value = cap ? rows[i].toUpperCase() : rows[i];
    const size = 240;
    const face = faces[slot];
    const css = canvasTypeface(face, size, "400 240px ReelDisplay, serif");
    c.font = css;
    const track =
      (selected.length === 3
        ? Math.max(-0.024, Math.min(0.09, spacing))
        : spacing) * size;
    c.letterSpacing = track + "px";
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    const m = c.measureText(value);
    const left = m.actualBoundingBoxLeft ?? 0,
      right = m.actualBoundingBoxRight ?? m.width;
    const ascent = m.actualBoundingBoxAscent ?? 175,
      descent = m.actualBoundingBoxDescent ?? 45;
    const width = Math.max(1, left + right),
      height = Math.max(1, ascent + descent);
    const scale = Math.min(maxWidth / width, maxHeight / height, 1.45);
    return {
      value,
      css,
      track,
      scale,
      width: width * scale,
      height: height * scale,
      x: left,
      y: ascent,
      i,
    };
  }
  type Run = ReturnType<typeof setLine>;
  function revealLine(
    r: Run,
    x: number,
    y: number,
    color: string,
    side: number,
    slant = false,
  ) {
    const time = elapsed(r.i);
    if (time < 0) return;
    const p = ease(time / (silk ? 0.57 : 0.32));
    c.save();
    c.translate(x, y);
    // Fixed crop, moving type. The right-aligned lines enter from the opposite side.
    c.beginPath();
    c.rect(-24, -20, r.width + 48, r.height + 40);
    c.clip();
    c.globalAlpha *= ease(time / (silk ? 0.29 : 0.14));
    if (silk) {
      c.translate(0, (1 - p) * (r.height * 0.76 + 18));
      if (slant) {
        c.translate((1 - p) * -72, 0);
        c.rotate(-0.032 * (1 - p));
      }
    } else {
      c.translate(side * (1 - p) * Math.min(125, r.width * 0.29), (1 - p) * 20);
      c.translate(r.width / 2, r.height / 2);
      c.scale(1 + 0.065 * (1 - p), 1 + 0.065 * (1 - p));
      c.translate(-r.width / 2, -r.height / 2);
    }
    c.scale(r.scale, r.scale);
    c.font = r.css;
    c.letterSpacing = r.track + "px";
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.fillStyle = color;
    c.shadowBlur = unit * 15;
    c.shadowOffsetY = unit * 4;
    c.shadowColor = ink === "#201d1b" ? "#ffffffad" : "#110d1599";
    c.fillText(r.value, r.x, r.y);
    c.restore();
  }
  function spread(top: boolean) {
    const a = top ? 0 : lower;
    if (a >= n || elapsed(a) < 0) return;
    const pair = top ? hero === 1 : n === 4;
    const center = top ? upper : middle;
    const compact = top && frame.high ? 0.71 : 1;
    c.save();
    c.translate(0, center);
    c.scale(compact, compact);
    if (silk) {
      const lead = top && pair;
      const first = setLine(
        a,
        lead ? 2 : pair || top ? 0 : 1,
        lead ? 600 : 816,
        lead ? 43 : pair ? 143 : 203,
        lead ? 0.18 : -0.034,
        lead,
      );
      const second = pair
        ? setLine(
            a + 1,
            top ? 0 : 1,
            top ? 848 : 727,
            top ? 200 : 159,
            top ? -0.034 : -0.044,
          )
        : undefined;
      const gap = lead ? 31 : 12;
      const height = first.height + (second ? second.height + gap : 0);
      const offset = top || !second ? 0 : Math.min(65, (826 - first.width) / 2);
      revealLine(first, -first.width / 2 - offset, -height / 2, ink, -1);
      if (second) {
        const drift = top ? 0 : Math.min(88, (829 - second.width) / 2);
        revealLine(
          second,
          -second.width / 2 + drift,
          height / 2 - second.height,
          top ? ink : accent,
          1,
          !top,
        );
      }
    } else {
      const first = setLine(
        a,
        top ? (pair ? 2 : 0) : 1,
        top ? 690 : 745,
        top && pair ? 88 : pair ? 123 : 192,
        top && pair ? -0.038 : -0.041,
      );
      const second = pair
        ? setLine(a + 1, 0, 810, top ? 184 : 163, -0.048)
        : undefined;
      const gap = top ? 17 : 11;
      const height = first.height + (second ? gap + second.height : 0);
      const width = Math.max(first.width, second?.width ?? 0);
      const edge = Math.min(412, width / 2 + 95);
      revealLine(
        first,
        top ? -edge : edge - first.width,
        -height / 2,
        top ? ink : accent,
        top ? -1 : 1,
      );
      if (second)
        revealLine(
          second,
          top ? edge - second.width : -edge,
          height / 2 - second.height,
          ink,
          top ? 1 : -1,
        );
    }
    c.restore();
  }
  spread(true);
  spread(false);
  c.restore();
}
