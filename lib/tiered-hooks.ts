import type { Pen } from "./reel-art";
import type { StarletFrame } from "./starlet";
import { selection, canvasTypeface, prepareTypeface } from "./typefaces";

export const tiered = {
  "Silk & Ink":
    "A serif headline unfolds between fine rules. A handwritten finish sweeps in below.",
  "Front Page":
    "Condensed capitals slide into place. A highlight opens across the second headline.",
} as const;
type Layout = keyof typeof tiered;
export function isTiered(name: string): name is Layout {
  return Object.hasOwn(tiered, name);
}
export function hasPortraitLayout(name?: string) {
  return name === "Starlet" || (!!name && isTiered(name));
}
const defaults = {
  "Silk & Ink": [
    "Cormorant Garamond 700",
    "Damion 400",
    "Instrument Serif 400 italic",
  ],
  "Front Page": [
    "League Gothic 400",
    "Newsreader 500 italic",
    "IBM Plex Mono 400",
  ],
};
export function prepareTiered(name: Layout) {
  return Promise.all(defaults[name].map(prepareTypeface));
}

// Short hooks get fewer rows, with no repeated words or extra copy.
function groups(words: string[]) {
  const n = words.length;
  if (n <= 4) return words.map((_, i) => i);
  const mid = Math.ceil(n * 0.46);
  const starts = [
    0,
    Math.max(1, Math.round(mid * 0.32)),
    mid,
    mid + Math.ceil((n - mid) / 2),
  ];
  return starts.filter(
    (i) =>
      !i ||
      !(
        /\d$/.test(words[i - 1]) &&
        /^(%|days?|years?|months?|hours?|minutes?|seconds?|million|thousand|kg|miles?)$/i.test(
          words[i],
        )
      ),
  );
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
  frame: StarletFrame = {},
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
  const [ink, paper, accent] = colors;
  const rate = Math.min(1, span / 2.35);
  const unit = Math.min(w / 1080, h / 1920);
  const ease = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
  const phase = (i: number) =>
    ease(
      (t - Math.min(span * 0.59, frame.ticks?.[starts[i]] ?? i * 0.29 * rate)) /
        (0.42 * rate),
    );
  c.save();
  c.translate(w / 2, (h - 1920 * unit) / 2);
  c.scale(unit, unit);
  c.globalAlpha *= ease((span - t) / 0.22);
  const middle = Math.max(1115, Math.min(1225, (frame.chin ?? 0) * 1920 + 180));
  const upper = frame.high ? 220 : 303;
  const squeeze = frame.high ? 0.73 : 1;
  function rule(x: number, y: number, length: number, p: number) {
    c.save();
    c.fillStyle = accent;
    c.globalAlpha *= p;
    c.fillRect(x, y, length * p, 4);
    c.restore();
  }
  function row(
    i: number,
    role: number,
    x: number,
    y: number,
    size: number,
    width: number,
    cap = false,
    tracking = 0,
    angle = 0,
    plate = false,
  ) {
    const p = phase(i);
    if (!p) return;
    const value = cap ? rows[i].toUpperCase() : rows[i];
    // Cycle through the whole type trio even on a single word.
    const slot =
      n === 1
        ? t / rate < 0.55
          ? 2
          : t / rate < 0.86
            ? 1
            : 0
        : n === 2 && i === 0 && t / rate < 0.62
          ? 2
          : role;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.letterSpacing = tracking + "px";
    c.font = canvasTypeface(
      faces[slot],
      size,
      "bold " + size + "px sans-serif",
    );
    const m = c.measureText(value),
      scale = Math.min(1, width / Math.max(1, m.width));
    const length = m.width * scale;
    c.globalAlpha *= p;
    if (plate) {
      c.rotate(-0.035);
      c.beginPath();
      c.rect(-length / 2 - 29, -size * 0.55, (length + 58) * p, size * 1.1);
      c.clip();
      c.fillStyle = accent;
      c.fillRect(-length / 2 - 29, -size * 0.55, length + 58, size * 1.1);
    } else if (silk) {
      c.beginPath();
      c.rect(
        -width * 0.58,
        -size * 0.85,
        width * 1.16 * (role === 1 ? p : 1),
        size * 1.7,
      );
      c.clip();
      c.translate(0, (1 - p) * size * 0.68);
    } else c.translate((i % 2 ? 1 : -1) * (1 - p) * 210, 0);
    c.scale(scale, Math.max(0.5, scale));
    c.fillStyle = plate ? paper : role === 1 ? accent : ink;
    if (!plate) {
      c.shadowColor = ink === "#201d1b" ? "#ffffffd9" : "#130f19b0";
      c.shadowBlur = unit * 15;
      c.shadowOffsetY = unit * 5;
    }
    c.fillText(value, 0, 0);
    c.restore();
  }
  const intro = n >= 3,
    hero = intro ? 1 : 0;
  const lower = hero + 1;
  c.save();
  c.translate(0, upper);
  c.scale(1, squeeze);
  if (silk) {
    if (intro) row(0, 2, 0, -126, 105, 570);
    rule(-390, -66, 780, phase(hero));
    row(hero, 0, 0, 54, 192, 828, true, -5);
    rule(390, 162, -780, phase(hero));
  } else {
    if (intro) {
      rule(-390, -112, 80, phase(0));
      row(0, 2, -12, -112, 64, 548, true, 7);
    }
    row(hero, 0, -32, 42, 238, 785, true, -2);
    rule(384, 154, -260, phase(hero));
  }
  c.restore();
  if (n > lower && phase(lower) > 0) {
    const pair = n === 4;
    if (silk) {
      row(
        lower,
        pair ? 0 : 1,
        pair ? -55 : 0,
        middle - (pair ? 65 : 0),
        pair ? 147 : 171,
        715,
        pair,
      );
      if (pair) row(3, 1, 90, middle + 77, 161, 665, false, 0, -0.104);
      const p = phase(n - 1);
      c.save();
      c.translate(pair ? 90 : 0, middle + (pair ? 165 : 97));
      c.rotate(-0.08);
      c.beginPath();
      c.rect(-294, -56, 590 * p, 105);
      c.clip();
      c.beginPath();
      c.moveTo(-279, 12);
      c.quadraticCurveTo(-65, -33, 267, 0);
      c.quadraticCurveTo(16, -9, -157, 26);
      c.lineWidth = 5;
      c.strokeStyle = accent;
      c.stroke();
      c.restore();
    } else {
      row(
        lower,
        pair ? 0 : 1,
        24,
        middle - (pair ? 76 : 0),
        pair ? 173 : 125,
        734,
        pair,
        0,
        0,
        true,
      );
      if (pair) row(3, 1, 68, middle + 96, 138, 694, false, 0, -0.04);
    }
  }
  c.restore();
}
