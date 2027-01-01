import { isOpening,prepareOpening,drawOpening } from "./openings";
import { isDepth, depthStyles, drawCover, prepareCover } from "./depth-hooks";
import {
  photoStyles,
  isQuartet,
  photoType,
  drawPhotos,
  isPhotoStyle,
} from "./tiered-hooks";
import { tiered, drawTiered, isTiered, prepareTiered } from "./tiered-hooks";
import { drawStarlet, prepareStarlet, type StarletFrame } from "./starlet";
import { canvasTypeface, prepareTypeface, selection } from "./typefaces";
import type { Pen } from "./reel-art";
export const templates = {
  ...depthStyles,
  ...photoStyles,
  Starlet:
    "Script sweeps in above tall capitals. A gold star settles in, then the rest appears below your face.",
  ...tiered,
  "Headline pop":
    "Offset phrases land in quick succession with oversized numbers.",
  "Type lift": "The final phrase rises through a moving mask.",
  "Paper portrait":
    "Type Lift above four photos that rise in pairs along the lower sides.",
  "Photo fan":
    "Left-aligned small caps, a tall serif headline and a tucked italic finish.",
  "Split cover":
    "A strong opening at upper left and an italic reply below the speaker.",
  "Marker swipe":
    "A compact sans opening and a wide, bold headline with a soft serif ending.",
  "Iris cover":
    "Right-aligned italic type above a large display serif, with a small closing line.",
  "Margin notes":
    "A quiet line above the speaker followed by a larger left-aligned statement below.",
  "Focus pull":
    "A centered stack of fine serif type, with a small italic lead and a light sans close.",
  "Film strip":
    "A crisp opening above the face, then a condensed title and italic close below.",
  Staircase:
    "A large serif lead with two gently indented lines, all above the speaker.",
  "Pen loop":
    "A bold line flows into a larger italic phrase, set low and clear of the eyes.",
} as const;
export const classic = {
  "Hard cut": "Two sharp title cuts with a contrasting final phrase.",
  Autograph: "A signature sweeps over a small-caps byline.",
  Rosewater: "A pale rose wash blooms behind delicate serif type.",
  "Off centre":
    "A large asymmetric heading meets a right-aligned italic reply.",
  "Soft focus":
    "A narrow italic lead and high-contrast serif headline resolve above an understated closing phrase.",
  "New classic":
    "A tall magazine headline with a short, widely spaced introduction and an italic sign-off.",
  Afterthought: "A second thought appears as a handwritten postscript.",
  "Two levels": "A small upper line floats above a bold oversized baseline.",
  "Film titles": "Widely spaced credits dissolve into the main title.",
  "Step cut":
    "Small caps rise into a fine serif headline, then an italic phrase settles to the right.",
} as const;
export type Template = keyof typeof templates | keyof typeof classic;
export const templateNames = Object.keys({
  ...templates,
  ...classic,
}) as Template[];
export function isTemplate(name: string): name is Template {
  return Object.hasOwn(templates, name) || Object.hasOwn(classic, name);
}
export function usesPhoto(name: string) {
  return isPhotoStyle(name);
}
const script = "Damion 400",
  serif = "Instrument Serif 400 italic",
  mono = "IBM Plex Mono 400",
  tall = "League Gothic 400";
export function prepareHook(name: string) {
  if(isOpening(name))return prepareOpening(name);
  if (isDepth(name) || name === "Flash Five") return prepareCover(name);
  if (name === "Starlet") return prepareStarlet();
  if (name === "Paper portrait") name = "Type lift";
  if (isPhotoStyle(name)) return prepareTiered(photoType(name));
  if (isTiered(name)) return prepareTiered(name);
  if (!isTemplate(name)) return Promise.resolve();
  return Promise.all([script, serif, mono, tall].map(prepareTypeface));
}
export type Frame = HTMLCanvasElement | OffscreenCanvas | ImageBitmap;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const pi = Math.PI;
// Keep words intact. The label opens, the headline lands, then the accent resolves.
export function hookPhrases(text: string) {
  const words = text.trim().split(/\s+/);
  if (words.length < 3) return words;
  const a = Math.max(1, Math.round(words.length * 0.26)),
    b = Math.max(a + 1, Math.floor(words.length * 0.68));
  return [
    words.slice(0, a).join(" "),
    words.slice(a, b).join(" "),
    words.slice(b).join(" "),
  ];
}
export function hookRole(index: number, count: number, t: number): 0 | 1 | 2 {
  if (count === 1) return t < 0.55 ? 2 : t < 0.86 ? 1 : 0;
  if (count === 2) return index === 0 ? (t < 0.62 ? 2 : 0) : 1;
  return index === 0 ? 2 : index === 1 ? 0 : 1;
}
export function composeHook(
  c: Pen,
  w: number,
  h: number,
  font: string,
  name: Template,
  colors: readonly string[],
  text: string,
  time: number,
  y: number,
  frames: readonly Frame[] = [],
  starlet?: StarletFrame,
) {
  if (name === "Paper portrait") {
    drawPhotos(c, w, h, name, frames, time, starlet?.span);
    if (!text.trim()) return;
    name = "Type lift";
    y = Math.min(y, 0.25);
  }
  if (isDepth(name))
    return drawCover(c, w, h, name, font, colors, text, time, starlet);
  if (isPhotoStyle(name)) {
    drawPhotos(c, w, h, name, frames, time, starlet?.span);
    if(isOpening(name))return drawOpening(c,w,h,name,colors,text,time,starlet);
    if (name === "Flash Five")
      return drawCover(c, w, h, name, font, colors, text, time, starlet);
    if (text.trim())
      drawTiered(c, w, h, photoType(name), font, colors, text, time, {
        ...starlet,
        titleAbove:
          isQuartet(name) || name === "Twin Frame" || name === "Afterglow",
        photoRow: name !== "Double Take",
      });
    return;
  }
  if (name === "Starlet")
    return drawStarlet(c, w, h, text, time, colors, starlet);
  if (isTiered(name))
    return drawTiered(c, w, h, name, font, colors, text, time, starlet);
  const [ink, paper, accent] = colors;
  const unit = Math.min(w, h * 0.99) / 1000;
  const parts = hookPhrases(text);
  const n = parts.length;
  const trio = selection(font).length === 3;
  const stacked = name === "Headline pop";
  const three = trio && n === 3;
  const words = text.trim().split(/\s+/),
    cut = words.length < 2 ? 0 : Math.ceil(words.length / 2);
  const lead = three ? parts[1] : words.slice(0, cut).join(" "),
    end = three ? parts[2] : words.slice(cut).join(" ");
  const faces = selection(font),
    alt = faces[1] ?? serif,
    note = faces[2] ?? mono;
  const ease = (delay = 0, len = 0.48) =>
    1 - (1 - clamp((time - delay) / len)) ** 3;
  const a = ease(),
    b = ease(0.2),
    d = ease(0.42),
    f = ease(0.59, 0.52);
  c.save();
  c.translate(w / 2, Math.min(h - 260 * unit, Math.max(260 * unit, h * y)));
  c.scale(unit, unit);
  c.lineCap = "round";
  c.lineJoin = "round";
  function box(
    x: number,
    cy: number,
    width: number,
    height: number,
    color: string,
    alpha = 1,
  ) {
    c.save();
    c.globalAlpha *= alpha;
    c.fillStyle = color;
    c.fillRect(x, cy, width, height);
    c.restore();
  }
  function line(points: number[], color = accent, size = 5) {
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = size;
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2)
      c.lineTo(points[i], points[i + 1]);
    c.stroke();
  }
  function ring(
    x: number,
    cy: number,
    rx: number,
    ry: number,
    angle: number,
    p: number,
    color = accent,
    weight = 5,
  ) {
    c.beginPath();
    c.ellipse(x, cy, rx, ry, angle, -0.6, -0.6 + p * 2 * pi);
    c.lineWidth = weight;
    c.strokeStyle = color;
    c.stroke();
  }
  function type(
    t: string,
    x: number,
    cy: number,
    size: number,
    width: number,
    face = font,
    color = ink,
    alpha = 1,
    rotate = 0,
    spacing = 0,
    position?: number,
  ) {
    if (trio && position !== undefined) {
      face = faces[hookRole(position, n, time)];
      alpha *= ease(position * 0.19, 0.32);
    }
    if (starlet?.fontOverride && !trio) face = font;
    const bottom =
      name === "Autograph" ? position !== n - 1 : position === n - 1 && n > 1;
    if (starlet?.layer && starlet.layer !== (bottom ? "bottom" : "top")) return;
    if (!t || alpha <= 0) return;
    c.save();
    c.translate(x, cy);
    c.rotate(rotate);
    c.globalAlpha *= alpha;
    c.fillStyle = color;
    c.textAlign = "center";
    c.textBaseline = "middle";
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
    );
    if ("letterSpacing" in c) c.letterSpacing = spacing + "px";
    const width0 = Math.max(1, c.measureText(t).width);
    if (width0 > width * 2.4 && t.length > 16 && t.includes(" ")) {
      const breaks = Array.from(t.matchAll(/ /g), (m) => m.index!);
      const mid = breaks.reduce((u, v) =>
        Math.abs(u - t.length / 2) < Math.abs(v - t.length / 2) ? u : v,
      );
      const rows = [t.slice(0, mid), t.slice(mid + 1)];
      const factor = Math.min(
        0.48,
        width / Math.max(1, ...rows.map((row) => c.measureText(row).width)),
      );
      c.scale(factor, factor);
      c.shadowColor = "#11152266";
      c.shadowBlur = unit * 8;
      rows.forEach((row, i) => c.fillText(row, 0, (i - 0.5) * size * 1.06));
      c.restore();
      return;
    }
    const scale = Math.min(1, width / width0);
    c.scale(scale, Math.max(0.48, scale));
    c.shadowColor = color === paper ? "transparent" : "#11152283";
    c.shadowBlur = unit * 10;
    c.shadowOffsetY = unit * 4;
    c.fillText(t, 0, 0);
    c.restore();
  }
  function reveal(
    x: number,
    cy: number,
    width: number,
    height: number,
    draw: () => void,
  ) {
    c.save();
    c.beginPath();
    c.rect(x, cy, width, height);
    c.clip();
    draw();
    c.restore();
  }
  function phrase(index: number) {
    return (
      t: string,
      x: number,
      y: number,
      size: number,
      width: number,
      face = font,
      color = ink,
      alpha = 1,
      rotate = 0,
      spacing = 0,
    ) => type(t, x, y, size, width, face, color, alpha, rotate, spacing, index);
  }
  const firstLine = phrase(Math.max(0, n - 2)),
    lastLine = phrase(n - 1);
  if (starlet?.layer !== "bottom" && colors[0] === "#201d1b")
    box(-439, -240, 878, 480, paper, 0.92);
  if (three && !stacked) {
    phrase(0)(
      parts[0].toUpperCase(),
      0,
      -215 + 16 * (1 - a),
      54,
      742,
      note,
      accent,
      a,
      0,
      5,
    );
    c.translate(0, 36);
    c.scale(0.95, 0.86);
  }
  switch (name) {
    case "Headline pop":
      parts.forEach((part, i) => {
        const t = ease(i * 0.17, 0.34);
        const pos = i - (parts.length - 1) / 2;
        const x = i % 2 ? 60 : -60;
        const cy = pos * 135;
        const big = /^\d+[.!?]?$/.test(part);
        phrase(i)(
          part,
          x,
          cy + 55 * (1 - t),
          (big ? 174 : 129) * (t + 0.12 * Math.sin(t * pi)),
          614,
          i === 1 && !big ? alt : font,
          i % 2 ? accent : ink,
          t,
        );
      });
      break;
    case "Type lift":
      firstLine(lead, 0, -81, 104, 734, alt, ink, a);
      reveal(-418, -12, 836, 193, () =>
        lastLine(end.toUpperCase(), 0, 70 + 180 * (1 - b), 161, 819, font, ink),
      );
      break;
    case "Hard cut":
      firstLine(lead.toUpperCase(), 0, -69, 130, 782);
      if (time > 0.23) lastLine(end, 0, 69, 145, 774, alt, accent);
      break;
    case "Autograph":
      firstLine(lead.toUpperCase(), 0, 110, 50, 675, note, ink, a, 0, 7);
      reveal(-420, -224, 841 * ease(0.15, 0.87), 324, () =>
        lastLine(end, 0, -29, 206, 749, script, ink, 1, -0.122),
      );
      break;
    case "Rosewater":
      if (starlet?.layer !== "bottom")
        ring(0, 0, 251 * a, 158 * a, -0.2, 1, "#f3aab538", 97);
      firstLine(lead, 0, -79, 76, 601, alt, ink, a);
      lastLine(end, 0, 42, 141, 728, serif, ink, b);
      break;
    case "Off centre":
      firstLine(lead, -91, -55, 147, 609, font, ink, a);
      lastLine(end, 142, 70 + 72 * (1 - b), 111, 487, alt, accent, b);
      break;
    case "Afterthought":
      firstLine(lead, -42, -55, 122, 707, font, ink, a);
      lastLine(end, 112, 89, 111, 542, script, accent, d, -0.12);
      if (starlet?.layer !== "top") line([0, 175, 360 * f, 143], accent, 3);
      break;
    case "Two levels":
      firstLine(lead, 0, -96, 59, 595, alt, accent, a, 0, 4);
      lastLine(end.toUpperCase(), 0, 38, 199, 814, tall, ink, b);
      break;
    case "Film titles":
      firstLine(lead.toUpperCase(), 0, -72, 39, 722, mono, accent, a, 0, 15);
      lastLine(end.toUpperCase(), 0, 41, 100, 810, font, ink, d, 0, 9);
      break;
  }
  c.restore();
}
