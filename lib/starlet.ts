import { canvasTypeface } from "./typefaces";
import type { Pen } from "./reel-art";

// Golden Script from the Dec 30 production renderer, in its native 1080 × 1920 coordinates.
export const starletSample = "Here’s how I film my talking videos";
let loading: Promise<void> | undefined;
export function prepareStarlet() {
  return (loading ??= Promise.all(
    [
      ["ReelScript", "greatvibes"],
      ["ReelDisplay", "instrumentserif"],
    ].map(async ([family, file]) => {
      const fonts =
        typeof document === "undefined"
          ? (globalThis as unknown as { fonts: FontFaceSet }).fonts
          : document.fonts;
      const font = new FontFace(family, "url(/reel-fonts/" + file + ".ttf)", {
        weight: "400",
      });
      fonts.add(await font.load());
    }),
  )
    .then(() => {})
    .catch((e) => {
      loading = undefined;
      throw e;
    }));
}
const ease = (n: number) => 1 - (1 - Math.min(1, Math.max(0, n))) ** 3;
function amountUnit(left: string, right: string) {
  return (
    (/(?:^|\s)[$€£¥₹]$/u.test(left) && /^\d/.test(right)) ||
    (/\d[%.,]?$/u.test(left) &&
      /^(?:%|(?:seconds?|secs?|mins?|minutes?|hours?|hrs?|days?|weeks?|months?|years?|percent|dollars?|pounds?|euros?|cents?|usd|gbp|eur|km|mi|miles?|kg|lb[s]?|million|billion|thousand|a\.?m|p\.?m)\b)/i.test(
        right,
      ))
  );
}
export function starletBreaks(words: string[]) {
  const n = words.length;
  if (n <= 2) return n === 1 || amountUnit(words[0], words[1]) ? [0] : [0, 1];
  const intro =
    /^(how|why|what|when|where|so|if)$/i.test(words[0]) && n >= 5 ? 2 : 1;
  const top = Math.min(n - 1, Math.max(intro + 1, Math.round(n * 0.44)));
  const tail = n - top;
  const indices = [0, intro, top];
  if (tail >= 2) indices.push(top + Math.max(1, Math.floor(tail * 0.44)));
  if (tail >= 4) indices.push(n - Math.max(1, Math.round(tail * 0.28)));
  return indices.filter((i) => !i || !amountUnit(words[i - 1], words[i]));
}
export function hookTypeface(name: string, size: number, role: 0 | 1 | 2 = 0) {
  const family =
    name === "Serif" ? "serif" : name === "Mono" ? "monospace" : "sans-serif";
  return canvasTypeface(name, size, "bold " + size + "px " + family, role);
}
type Face = [string, number, number, string?, (0 | 1 | 2)?];
const script: Face = ["ReelScript, ReelDisplayItalic, cursive", 164, 0],
  display: Face = ["ReelDisplay, Georgia, serif", 315, -7],
  close: Face = ["ReelDisplay, Georgia, serif", 212, -5];
function line(
  c: Pen,
  text: string,
  [family, size, spacing, override, role]: Face,
  color: string,
  x: number,
  y: number,
  max: number,
  height: number,
  angle = 0,
  reveal = 1,
) {
  c.save();
  c.font = override
    ? hookTypeface(override, size, role)
    : "400 " + size + "px " + family;
  c.letterSpacing = spacing + "px";
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  const m = c.measureText(text),
    left = m.actualBoundingBoxLeft,
    right = m.actualBoundingBoxRight;
  const w = Math.max(1, left + right, m.width),
    h = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
  const s = Math.min(max / w, height / h, 1.27),
    dx = (left - right) * 0.5,
    dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) * 0.5;
  c.translate(x, y);
  c.rotate(angle);
  c.scale(s, s);
  const unit = Math.abs(c.getTransform().a);
  if (reveal < 1) {
    c.beginPath();
    c.rect(-w * 0.56, -350, w * 1.12 * reveal, 700);
    c.clip();
  }
  c.shadowColor = "#140b12b0";
  c.shadowBlur = 12 * unit;
  c.shadowOffsetY = 5 * unit;
  c.lineJoin = "round";
  c.strokeStyle = "#21141d60";
  c.lineWidth = 5;
  c.strokeText(text, dx, dy);
  c.shadowColor = "transparent";
  c.fillStyle = color;
  c.fillText(text, dx, dy);
  c.restore();
  return { w: w * s, h: h * s };
}
function glint(c: Pen, x: number, y: number, size: number, time: number) {
  if (time <= 0 || time >= 1) return;
  const s = size * Math.sin(time * Math.PI) ** 1.65;
  c.save();
  c.translate(x + time * 10, y - time * 12);
  c.rotate(0.33 * time - 0.15);
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1.5 * s);
  glow.addColorStop(0, "#fffddcb0");
  glow.addColorStop(1, "#ffffea00");
  c.fillStyle = glow;
  c.fillRect(-2 * s, -2 * s, 4 * s, 4 * s);
  c.scale(0.72, 1);
  c.beginPath();
  c.moveTo(0, -s);
  for (let i = 0; i < 4; i++) {
    c.bezierCurveTo(0.12 * s, -s * 0.11, 0.1 * s, -s * 0.11, s, 0);
    c.rotate(Math.PI / 2);
  }
  c.fillStyle = "#fff";
  c.fill();
  c.restore();
}
const foil = [
  "#fff3b5",
  "#aa692e",
  "#ffe6a0",
  "#92511d",
  "#ffefa8",
  "#d18e3b",
  "#fff8d8",
  "#ad6c2b",
  "#ffdc71",
  "#edb952",
];
function pin(c: Pen, x: number, y: number, size: number, time: number) {
  if (time <= 0) return;
  const p = ease(time / 0.28),
    r = size * (p + 0.11 * Math.sin(p * Math.PI));
  c.save();
  c.translate(x, y);
  c.rotate(0.27 - (1 - p) * 0.68);
  c.scale(r, r);
  const point = (i: number) => {
    const a = (i / 5 - 0.5) * Math.PI,
      radius = i % 2 ? 0.46 : 1;
    return [Math.cos(a) * radius, Math.sin(a) * radius] as const;
  };
  c.beginPath();
  for (let i = 0; i < 10; i++) c.lineTo(...point(i));
  c.closePath();
  c.shadowColor = "#2c160ccb";
  c.shadowBlur = 9;
  c.shadowOffsetY = 5;
  c.fillStyle = "#ca9347";
  c.fill();
  c.shadowColor = "transparent";
  c.lineWidth = 0.025;
  c.strokeStyle = "#ffefbf";
  c.stroke();
  for (let i = 0; i < 10; i++) {
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(...point(i));
    c.lineTo(...point(i + 1));
    c.closePath();
    const g = c.createLinearGradient(0, 0, ...point(i % 2 ? i + 1 : i));
    g.addColorStop(0, foil[i]);
    g.addColorStop(1, foil[(i + 3) % 10]);
    c.fillStyle = g;
    c.fill();
  }
  c.restore();
  glint(c, x - size * 0.34, y - size * 0.34, size * 0.86, (time - 0.07) / 0.48);
}
export type StarletFrame = {
  layer?: "top" | "bottom";
  fontOverride?: string;
  crown?: import("./depth-hooks").Crown;
  high?: boolean;
  chin?: number;
  span?: number;
  ticks?: number[];
};
export function starletFrame(face?: { y: number; size: number }): StarletFrame {
  if (!face) return {};
  const height = (face.size * 9) / 16;
  return { high: face.y - height * 0.12 < 0.37, chin: face.y + height * 0.49 };
}
export function drawStarlet(
  c: Pen,
  w: number,
  h: number,
  text: string,
  time: number,
  colors: readonly string[],
  frame: StarletFrame = {},
) {
  const styled = ([family, size, spacing]: Face, role: 0 | 1 | 2): Face => [
    family,
    size,
    spacing,
    frame.fontOverride,
    role,
  ];
  const span = frame.span ?? 3;
  if (time >= span || span <= 0) return;
  const words = text.trim().split(/\s+/),
    indices = starletBreaks(words);
  const rows = indices.map((index, i) => ({
    text: words.slice(index, indices[i + 1]).join(" "),
    at:
      i === 0
        ? 0
        : Math.min(
            span * 0.63,
            Math.max(
              0,
              frame.ticks?.[index] ?? i * Math.min(0.32, span * 0.122),
            ),
          ),
  }));
  const low = !!frame.high,
    chin = frame.chin ?? 0,
    compact = low || chin > 0.55;
  const floor = Math.max(310, Math.min(622, (low ? 0.06 : 0.26) * 1920 - 26));
  const fit = low
    ? Math.min(1, Math.max(0.54, (1350 - chin * 1920 - 20) / 403))
    : 1;
  const rate = Math.min(1, span / 2.45);
  const single = rows.length === 1,
    lower = rows.slice(2);
  const width = 840,
    top = low ? 942 : Math.max(92, floor - 375),
    bottom = low ? 1340 : floor;
  const split = compact && lower.length ? top + (bottom - top) * 0.49 : bottom;
  const part = (i: number) => (time - rows[i].at) / rate;
  const golden = colors[0] === "#fffaf1",
    ink = golden ? "#ffffff" : colors[0],
    accent = golden ? "#fff0c2" : colors[2];
  c.save();
  const scale = Math.min(w / 1080, h / 1920);
  c.translate(w / 2, h / 2);
  c.scale(scale, scale);
  c.translate(-540, -960);
  c.translate(540, 1350);
  c.scale(fit, fit);
  c.translate(-540, -1350);
  const u = Math.min(1, (span - time) / Math.min(0.25, span * 0.16)),
    fade = u * u * (3 - 2 * u);
  c.globalAlpha *= fade;
  c.translate(0, -32 * (1 - fade));
  const splitPair = rows.length === 2;
  if (!single && frame.layer !== "bottom")
    line(
      c,
      rows[0].text,
      styled(script, 1),
      ink,
      540 - width * 0.237,
      top + (split - top) * 0.164,
      width * 0.54,
      (split - top) * 0.32,
      -0.075,
      0.08 + 0.92 * ease(part(0) / 0.48),
    );
  const heroTime = part(single ? 0 : 1),
    progress = ease((heroTime + 0.015) / 0.31);
  if (
    progress > 0 &&
    (!frame.layer || frame.layer === (splitPair ? "bottom" : "top"))
  ) {
    const y =
      top + (split - top) * (single ? 0.5 : 0.664) + 27 * (1 - progress);
    c.save();
    c.globalAlpha *= progress;
    const box = line(
      c,
      rows[single ? 0 : 1].text.toUpperCase(),
      styled(display, 0),
      accent,
      540,
      y,
      width * 0.92,
      (split - top) * (single ? 0.84 : 0.61),
    );
    c.restore();
    pin(
      c,
      540 + box.w * 0.46,
      y - box.h * 0.43,
      Math.min(57, (split - top) * 0.16),
      heroTime - 0.08,
    );
  }
  const from = compact ? split + 6 : Math.max(971, chin * 1920 + 30),
    to = compact ? bottom : 1350;
  const height = to - from,
    sign = lower.length === 3,
    mainHeight = height * (sign ? 0.48 : lower.length === 2 ? 0.56 : 0.88);
  if (frame.layer !== "top")
    lower.forEach(({ text }, i) => {
      const elapsed = part(i + 2);
      if (elapsed < 0) return;
      const p = ease((elapsed + 0.01) / 0.26),
        signature = i === 2;
      const rowHeight =
        i === 0
          ? mainHeight
          : i === 1
            ? height * (sign ? 0.31 : 0.38)
            : height * 0.185;
      const y =
        from +
        (i === 0
          ? mainHeight / 2
          : i === 1
            ? mainHeight + height * 0.033 + rowHeight / 2
            : height - rowHeight / 2);
      const x = 540 + width * (signature ? 0.234 : i === 1 ? -0.055 : 0);
      c.save();
      c.globalAlpha *= p;
      c.translate((1 - p) * (i === 1 ? 42 : -32), 14 * (1 - p));
      const lead =
        i === 1
          ? text.match(/^(my|the|to|a|your|in|on|for|with) (.+)$/i)
          : null;
      const box = line(
        c,
        signature ? text : (lead?.[2] ?? text).toUpperCase(),
        signature ? styled(close, 2) : styled(display, i === 1 ? 2 : 0),
        ink,
        x + (lead ? width * 0.07 : 0),
        y,
        width * (signature ? 0.47 : lead ? 0.69 : 0.88),
        rowHeight,
      );
      if (lead)
        line(
          c,
          lead[1],
          styled(script, 1),
          ink,
          x - width * 0.015 - box.w / 2,
          y - rowHeight * 0.13,
          width * 0.135,
          rowHeight * 0.65,
          -0.16,
        );
      if (i === 1)
        pin(
          c,
          x + (lead ? width * 0.07 : 0) + box.w * 0.5 + rowHeight * 0.15,
          y - rowHeight * 0.26,
          rowHeight * 0.18,
          elapsed - 0.05,
        );
      c.restore();
    });
  c.restore();
}
