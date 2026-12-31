import { faceMeter } from "./face-frame";
import type { Pen } from "./reel-art";
import { hookTypeface, type StarletFrame } from "./starlet";
import { canvasTypeface, selection, prepareTypeface } from "./typefaces";

export const depthStyles = {
  Masthead:
    "Oversized magazine capitals rise behind your head, followed by an italic closing line.",
  "Cover Cut":
    "A small, spaced introduction leads into a bold headline behind the hairline and an italic close.",
} as const;
type DepthName = keyof typeof depthStyles;
export function isDepth(name: string): name is DepthName {
  return Object.hasOwn(depthStyles, name);
}
export type Crown = {
  points: number[][];
  top: number;
  chin: number;
  settledChin?: number;
  settledTop?: number;
};
const families = {
  Masthead: ["Playfair Display 700", "Newsreader 500 italic", "Figtree 600"],
  "Cover Cut": [
    "Barlow Semi Condensed 700",
    "Newsreader 500 italic",
    "Figtree 600",
  ],
  "Flash Five": ["Barlow 700", "Outfit 600", "Figtree 600"],
};
export function prepareCover(name: keyof typeof families) {
  return Promise.all(families[name].map((face) => prepareTypeface(face)));
}

// Find a continuous edge around the tracked face. Penalize abrupt radius
// changes so isolated highlights have little influence on the outline.
export function traceCrown(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  face: { x: number; y: number; size: number },
) {
  const cx = face.x * w,
    cy = face.y * h,
    r = face.size * w;
  const steps = 81,
    levels = 51;
  const back = new Uint8Array(steps * levels);
  const sx: number[] = [],
    sy: number[] = [];
  let scores = new Float32Array(levels);
  for (let i = 0; i < steps; i++) {
    const a = (Math.PI * i) / (steps - 1);
    sx.push(-Math.cos(a) * r * 0.61);
    sy.push(-Math.sin(a) * r * 0.76);
    const row = new Float32Array(levels);
    const sample = (j: number) => {
      const k = 0.66 + j * 0.016;
      const x = Math.min(w - 1, Math.max(0, Math.round(cx + sx[i] * k)));
      const y = Math.min(h - 1, Math.max(0, Math.round(cy + sy[i] * k)));
      return 4 * (y * w + x);
    };
    for (let j = 0; j < levels; j++) {
      const lo = sample(j - 1.4),
        hi = sample(j + 1.4);
      let edge = 0;
      for (let ch = 0; ch < 3; ch++)
        edge += Math.abs(pixels[lo + ch] - pixels[hi + ch]);
      let best = -Infinity;
      for (let k = Math.max(0, j - 4); k <= Math.min(levels - 1, j + 4); k++) {
        const cost = scores[k] - 4 * (j - k) ** 2;
        if (cost > best) {
          best = cost;
          back[i * levels + j] = k;
        }
      }
      row[j] = best + Math.min(108, edge / 3) - 0.062 * (j - 24) ** 2;
    }
    scores = row;
  }
  let j = scores.indexOf(Math.max(...scores));
  const points: number[][] = [];
  for (let i = steps - 1; i >= 0; i--) {
    const k = 0.66 + j * 0.016;
    points.unshift([(cx + sx[i] * k) / w, (cy + sy[i] * k) / h]);
    j = back[i * levels + j];
  }
  // Fit a smooth silhouette through adjacent rays instead of joining jagged pixel edges.
  return points.map((point, i) =>
    i === 0 || i === steps - 1
      ? point
      : point.map((v, k) => (points[i - 1][k] + 2 * v + points[i + 1][k]) / 4),
  );
}

// Move the previous outline with the subject before blending. This damps
// individual edge jumps without dragging the whole mask behind a moving face.
export function smoothCrown(
  next: number[][],
  previous: number[][] | undefined,
  dt: number,
) {
  if (!previous || previous.length !== next.length || dt <= 0 || dt > 0.2)
    return next;
  const shift = [0, 1].map((k) => {
    const offsets = next
      .map((p, i) => p[k] - previous[i][k])
      .sort((a, b) => a - b);
    return offsets[Math.floor(offsets.length / 2)];
  });
  if (Math.hypot(...shift) > 0.12) return next;
  const mix = 1 - Math.exp(-dt / 0.065);
  return next.map((p, i) =>
    p.map((v, k) => {
      const old = previous[i][k] + shift[k];
      const blended = old + (v - old) * mix;
      // Prefer the outside of the hair at the crown to avoid flashes of ink.
      return k === 1 && i >= 18 && i <= 62
        ? Math.min(blended, v + 0.002)
        : blended;
    }),
  );
}

export function crownTracker() {
  let detect = faceMeter();
  let prior: Crown | undefined,
    last = -Infinity;
  const canvas = new OffscreenCanvas(270, 480);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  let anchor: number | undefined;
  let settledChin: number | undefined, settledTop: number | undefined;
  // Ignore tiny changes in the detected bounds. Only the mask follows every frame.
  function settle(prev: number | undefined, next: number) {
    if (prev === undefined || Math.abs(next - prev) > 0.12) return next;
    return Math.abs(next - prev) < 0.014 ? prev : prev + 0.13 * (next - prev);
  }
  return (
    src: OffscreenCanvas | HTMLCanvasElement,
    t: number,
  ): Crown | undefined => {
    const dt = t - last;
    if (dt < 0 || dt > 0.25) {
      if (prior) detect = faceMeter();
      prior = undefined;
      anchor = settledTop = settledChin = undefined;
    }
    last = t;
    const face = detect(src, t, 0.5);
    if (!face) {
      prior = undefined;
      anchor = settledChin = settledTop = undefined;
      return;
    }
    const w = Math.min(432, src.width),
      h = Math.round((w * src.height) / src.width);
    if (canvas.height !== h) canvas.height = h;
    ctx.drawImage(src, 0, 0, w, h);
    const points = smoothCrown(
      traceCrown(ctx.getImageData(0, 0, w, h).data, w, h, face),
      prior?.points,
      dt,
    );
    const top = Math.min(...points.map((p) => p[1]));
    anchor = anchor === undefined ? top : anchor + 0.17 * (top - anchor);
    const chin = face.y + ((face.size * w) / h) * 0.52;
    settledChin = settle(settledChin, chin);
    settledTop = settle(settledTop, top);
    prior = { points, top: anchor, chin, settledChin, settledTop };
    return prior;
  };
}

export function drawCover(
  c: Pen,
  w: number,
  h: number,
  name: keyof typeof families,
  font: string,
  colors: readonly string[],
  text: string,
  t: number,
  frame: StarletFrame = {},
) {
  const span = frame.span ?? 3;
  if (!text.trim() || t >= span || span <= 0) return;
  const words = text.trim().split(/\s+/),
    n = words.length;
  const photo = name === "Flash Five",
    classic = name === "Masthead";
  const selected = selection(font),
    faces = selected.length === 3 ? selected : families[name];
  let split =
    n < 3
      ? 0
      : photo
        ? Math.max(1, n - Math.min(3, Math.ceil(n * 0.4)))
        : Math.max(1, Math.floor(n * 0.28));
  if (!photo)
    while (
      split > 0 &&
      split < n - 2 &&
      /^(a|the|my|an|this|your|how|to|i|from|and|of|is|can|you|in|for)$/i.test(
        words[split],
      )
    )
      split++;
  const single =
    classic ||
    (name === "Cover Cut" && n - split === 3) ||
    /^(a|an|the|my|your|and|in|on|to|of|for|from)$/i.test(words[split + 1]);
  const end = photo
    ? Math.max(split + 1, n - 1)
    : n === 1
      ? 1
      : Math.min(n - 1, split + (single ? 1 : 2));
  const rows = [
    words.slice(0, split).join(" "),
    words.slice(split, end).join(" "),
    words.slice(end).join(" "),
  ];
  const u = Math.min(w / 1080, h / 1920),
    tempo = Math.min(1, span / 2.3),
    clock = t / tempo;
  const head = frame.crown;
  const crownY = head ? (head.top * h - (h - 1920 * u) / 2) / u : 530;
  const cut = name === "Cover Cut";
  const hairline =
    head?.settledTop === undefined
      ? crownY
      : (head.settledTop * h - (h - 1920 * u) / 2) / u;
  const base = photo
    ? 625
    : Math.max(238, Math.min(810, head ? hairline : frame.high ? 320 : 425));
  const ease = (v: number) => 1 - (1 - Math.min(1, Math.max(0, v))) ** 4;
  c.save();
  c.globalAlpha *= ease((span - t) / 0.25);
  if (head && !photo) {
    c.beginPath();
    c.rect(0, 0, w, h);
    const edge = head.points;
    const inset = Math.max(0.75, w * 0.0025);
    c.moveTo(edge[0][0] * w, edge[0][1] * h - inset);
    for (let j = 1; j < edge.length - 1; j++) {
      const [x, y] = edge[j],
        next = edge[j + 1];
      c.quadraticCurveTo(
        x * w,
        y * h - inset,
        ((x + next[0]) * w) / 2,
        ((y + next[1]) * h) / 2 - inset,
      );
    }
    c.lineTo(
      edge[edge.length - 1][0] * w,
      edge[edge.length - 1][1] * h - inset,
    );
    c.lineTo(head.points.at(-1)![0] * w, h);
    c.lineTo(head.points[0][0] * w, h);
    c.closePath();
    c.clip("evenodd");
  }
  c.translate((w - 1080 * u) / 2, (h - 1920 * u) / 2);
  c.scale(u, u);
  function line(
    i: number,
    role: number,
    bottom: number,
    maxH: number,
    maxW: number,
    color: string,
    delay: number,
    phrase = rows[i],
  ) {
    if (!phrase || (!cut && clock < delay)) return 0;
    const layer =
      i === 2 || (i === 1 && rows[0] && !rows[2]) ? "bottom" : "top";
    const p = ease((clock - delay) / (classic ? 0.58 : cut ? 0.51 : 0.36));
    const value = !photo && i !== 2 ? phrase.toUpperCase() : phrase;
    const slot =
      n === 1
        ? clock < 0.45
          ? 2
          : clock < 0.83
            ? 1
            : 0
        : n === 2 && i === 1 && clock < 0.6
          ? 2
          : role;
    c.save();
    c.font =
      frame.fontOverride && selected.length !== 3
        ? hookTypeface(frame.fontOverride, 220)
        : canvasTypeface(faces[slot], 220, "bold 220px sans-serif");
    c.letterSpacing =
      (cut ? [32, -6, -3][i] : i === 0 && !photo ? 21 : -5) + "px";
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    const m = c.measureText(value),
      l = m.actualBoundingBoxLeft ?? 0,
      asc = m.actualBoundingBoxAscent ?? 170,
      desc = m.actualBoundingBoxDescent ?? 30;
    const width = Math.max(1, l + (m.actualBoundingBoxRight ?? m.width)),
      height = Math.max(1, asc + desc);
    const scale = Math.min(maxW / width, maxH / height);
    const overlap =
      head && !photo && i === 1 ? Math.min(60, height * scale * 0.205) : 0;
    if (clock < delay || (frame.layer && frame.layer !== layer)) {
      c.restore();
      return height * scale - overlap;
    }
    c.translate(
      (1080 - width * scale) / 2,
      bottom +
        overlap -
        desc * scale +
        (classic ? 34 : cut ? 22 : 32) * (1 - p),
    );
    c.scale(scale, scale);
    c.globalAlpha *= p;
    c.fillStyle = color;
    if (!photo) {
      // A narrow, soft edge keeps the fine strokes legible on light footage.
      c.shadowColor = colors[0] === "#201d1b" ? "#ffffffb0" : "#140d0ab8";
      c.shadowBlur = (i === 2 ? 12 : 8) * u;
      c.shadowOffsetY = 3 * u;
      c.lineJoin = "round";
      c.lineWidth = 3 / scale;
      c.strokeStyle = colors[0] === "#201d1b" ? "#ffffff40" : "#120e0b30";
      c.strokeText(value, l, 0);
    } else {
      c.shadowColor = "#0f0c183d";
      c.shadowBlur = 10 * u;
      c.shadowOffsetY = 3 * u;
    }
    c.fillText(value, l, 0);
    c.restore();
    return height * scale - overlap;
  }
  if (photo) {
    line(2, 1, base, 125, 930, colors[2], 0.32);
    line(1, 0, base - (rows[2] ? 150 : 0), 120, 930, colors[2], 0.14);
    line(0, 2, base - (rows[2] ? 150 : 0) - 155, 55, 942, colors[0], 0);
  } else if (cut) {
    const height = line(
      1,
      0,
      base,
      Math.min(262, base - (rows[0] ? 166 : 90)),
      792,
      colors[0],
      rows[0] ? 0.12 : 0,
    );
    line(0, 2, base - height - 36, 46, 780, colors[0], 0);
  } else {
    const height = line(
      1,
      0,
      base,
      Math.min(295, base - (rows[0] ? 150 : 80)),
      865,
      colors[0],
      0,
    );
    line(0, 2, base - height - 30, 44, 880, colors[2], 0);
  }
  c.restore();
  if (!photo && rows[2]) {
    c.save();
    c.translate((w - 1080 * u) / 2, (h - 1920 * u) / 2);
    c.scale(u, u);
    c.globalAlpha *= ease((span - t) / 0.25);
    {
      const tail = rows[2],
        words = tail.split(" ");
      const lines = [tail];
      if (tail.length > 22 && words.length > 1) {
        const breaks = Array.from(tail.matchAll(/ /g), (m) => m.index!);
        const mid = breaks.reduce((a, b) =>
          Math.abs(a - tail.length / 2) < Math.abs(b - tail.length / 2) ? a : b,
        );
        lines.splice(0, 1, tail.slice(0, mid), tail.slice(mid + 1));
      }
      const chin = head?.settledChin ?? head?.chin ?? frame.chin ?? 0.49;
      const close = Math.min(
        1470 - 116 * (lines.length - 1),
        Math.max(1110, chin * 1920 + 173),
      );
      lines.forEach((part, j) =>
        line(
          2,
          1,
          close + j * 116,
          classic ? 105 : 94,
          classic ? 793 : 744,
          colors[0],
          0.45 + j * 0.08,
          part,
        ),
      );
    }
    c.restore();
  }
}
