import { canvasTypeface, prepareTypeface, selection } from "./typefaces";
import type { Pen } from "./reel-art";
export const templates = {
  Starlet:
    "A handwritten lead, tall capitals and a gold star that settles into place.",
  "Cover story": "A magazine masthead unfolds over a hand-drawn underline.",
  "Spine flip": "A phrase pivots into a vertical spine beside the headline.",
  "Corner duet": "Two phrases meet inside an opening corner rule.",
  "Halo type": "Two fine orbits trace an italic headline.",
  "Bias cut": "Opposing lines meet across an angled ribbon.",
  "Grid shift": "Large type contracts into columns as a color block slides in.",
  "Headline pop":
    "Offset phrases land in quick succession with oversized numbers.",
  "Type lift": "The final phrase rises through a moving mask.",
  "Paper portrait":
    "A torn paper edge peels back to reveal a portrait and headline.",
  "Photo fan": "Three instant prints swing open above a caption.",
  "Split cover": "Two panels part to reveal a split magazine cover.",
  "Marker swipe": "A translucent highlighter follows the key phrase.",
  "Iris cover": "A circular window opens onto the footage beside the title.",
  "Margin notes": "A handwritten note and curved arrow annotate a headline.",
  "Focus pull": "Letter spacing tightens as the crop marks come into focus.",
  "Film strip": "Three opening frames roll into a film contact sheet.",
  Staircase: "The words step down in staggered, alternating type.",
  "Pen loop": "A hand-drawn ellipse doubles back around the final phrase.",
} as const;
export const classic = {
  "Hard cut": "Two sharp title cuts with a contrasting final phrase.",
  Autograph: "A signature sweeps over a small-caps byline.",
  Rosewater: "A pale rose wash blooms behind delicate serif type.",
  "Off centre":
    "A large asymmetric heading meets a right-aligned italic reply.",
  "Soft focus": "A soft glow fades away as the words come into focus.",
  "New classic": "A serif title resolves between two growing hairlines.",
  Afterthought: "A second thought appears as a handwritten postscript.",
  "Two levels": "A small upper line floats above a bold oversized baseline.",
  "Film titles": "Widely spaced credits dissolve into the main title.",
  "Step cut": "Stacked strips reveal the words in sharp, rhythmic cuts.",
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
  return ["Film strip", "Photo fan", "Paper portrait", "Iris cover"].includes(
    name,
  );
}
const script = "Damion 400",
  serif = "Instrument Serif 400 italic",
  mono = "IBM Plex Mono 400",
  tall = "League Gothic 400";
export function prepareHook(name: string) {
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
) {
  const [ink, paper, accent] = colors;
  const unit = Math.min(w, h * 0.99) / 1000;
  const parts = hookPhrases(text);
  const n = parts.length;
  const trio = selection(font).length === 3;
  const stacked = ["Starlet", "Headline pop", "Staircase", "Step cut"].includes(
    name,
  );
  const single = [
    "Photo fan",
    "Film strip",
    "Focus pull",
    "Soft focus",
  ].includes(name);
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
  const gold = "#ffdc88";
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
  function star(x: number, cy: number, r: number) {
    c.save();
    c.translate(x, cy);
    c.rotate((1 - d) * pi * 0.7);
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const radius = i % 2 ? r * 0.23 : r;
      c.lineTo(
        Math.cos((pi * i) / 4) * radius,
        Math.sin((pi * i) / 4) * radius,
      );
    }
    c.closePath();
    c.fillStyle = gold;
    c.fill();
    c.restore();
  }
  function photo(
    i: number,
    x: number,
    cy: number,
    width: number,
    height: number,
    angle = 0,
    border = 0,
  ) {
    c.save();
    c.translate(x, cy);
    c.rotate(angle);
    c.translate(-width / 2, -height / 2);
    if (border) {
      c.shadowColor = "#0005";
      c.shadowBlur = 10 * unit;
      box(-border, -border, width + 2 * border, height + 3 * border, "#fffaf0");
      c.shadowBlur = 0;
    }
    const frame = frames[Math.min(i, frames.length - 1)];
    if (frame && frame.width && frame.height) {
      const sw = Math.min(frame.width, (frame.height * width) / height),
        sh = (sw * height) / width;
      c.drawImage(
        frame,
        (frame.width - sw) / 2,
        (frame.height - sh) * 0.33,
        sw,
        sh,
        0,
        0,
        width,
        height,
      );
    } else {
      const sky = c.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, ["#796251", "#384a65", "#9e735e"][i]);
      sky.addColorStop(1, "#ffddb0");
      c.fillStyle = sky;
      c.fillRect(0, 0, width, height);
      c.beginPath();
      c.fillStyle = "#fff1c9";
      c.arc(width * (0.25 + 0.24 * i), height * 0.48, width * 0.1, 0, 2 * pi);
      c.fill();
      c.beginPath();
      c.moveTo(0, height);
      c.lineTo(0, height * 0.65);
      c.lineTo(width * 0.48, height * 0.79);
      c.lineTo(width, height * 0.52);
      c.lineTo(width, height);
      c.fillStyle = "#293448";
      c.fill();
    }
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
  if (colors[0] === "#201d1b") box(-439, -240, 878, 480, paper, 0.92);
  if (three && !single && !stacked) {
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
  function photoCaption() {
    if (three) phrase(0)(parts[0], 0, -231, 50, 680, note, accent, a);
    if (n > 1) firstLine(parts[n - 2], 0, 132, 75, 755, font, ink, b);
    lastLine(end, 0, n === 1 ? 156 : 209, 76, 740, alt, accent, d, -0.035);
  }
  switch (name) {
    case "Starlet": {
      // Keep Starlet's original thirds, handwritten lead and condensed headline.
      const split = words.length < 3 ? cut : Math.ceil(words.length / 3);
      const next = Math.ceil((2 * words.length) / 3);
      const first = words.slice(0, split).join(" ");
      const middle = words.slice(split, next).join(" ").toUpperCase();
      const last = words.slice(next).join(" ");
      // Wipe from the chosen trio into the signature lettering as the stars land.
      function sweep(delay: number, draw: (original: boolean) => void) {
        const progress = trio ? ease(delay, 0.36) : 1;
        if (progress === 0 || progress === 1) {
          draw(progress === 1);
          return;
        }
        const edge = -440 + 880 * progress;
        reveal(edge, -260, 440 - edge, 520, () => draw(false));
        reveal(-440, -260, edge + 440, 520, () => draw(true));
      }
      sweep(n === 1 ? 0.9 : 0.52, (original) =>
        type(
          middle,
          0,
          5 + 65 * (1 - b),
          215,
          708,
          original ? tall : faces[hookRole(n === 1 ? 0 : 1, n, time)],
          ink,
          b,
        ),
      );
      if (first)
        reveal(-413, -235, 830 * a, 230, () =>
          sweep(n === 2 ? 0.72 : 0.32, (original) =>
            type(
              first,
              -88,
              -133,
              136,
              580,
              original ? script : faces[hookRole(0, n, time)],
              ink,
              1,
              -0.09,
            ),
          ),
        );
      star(344, -110, 66 * d);
      star(395, -155, 19 * f);
      if (last) type(last, 38, 153 + (1 - d) * 39, 88, 686, alt, accent, d);
      break;
    }
    case "Cover story":
      firstLine(lead.toUpperCase(), 0, -131, 52, 700, note, accent, a, 0, 9);
      c.save();
      c.scale(1, 0.05 + 0.95 * b);
      lastLine(end, 0, 0, 196, 808, alt, ink, b);
      c.restore();
      reveal(-400, 60, 800 * d, 120, () => {
        c.strokeStyle = accent;
        c.lineWidth = 8;
        c.beginPath();
        c.moveTo(-344, 142);
        c.quadraticCurveTo(-90, 78, 357, 102);
        c.quadraticCurveTo(105, 98, -198, 153);
        c.stroke();
      });
      break;
    case "Spine flip":
      firstLine(
        lead.toUpperCase(),
        -326 * a,
        -4,
        62,
        386,
        note,
        accent,
        a,
        (-pi / 2) * a,
        4,
      );
      line([-258, -200, -258, -200 + 400 * b]);
      reveal(-221, -202, 650 * d, 404, () =>
        lastLine(end, 83 - 105 * (1 - d), 0, 171, 600),
      );
      break;
    case "Corner duet":
      line([-408, -156 + 250 * a, -408, -156, -408 + 360 * a, -156]);
      firstLine(lead, -60 - 380 * (1 - a), -58, 124, 582, font, ink, a);
      lastLine(end, 70 + 340 * (1 - b), 70, 146, 681, alt, accent, b);
      line([402 - 195 * d, 168, 402, 168, 402, 168 - 104 * d]);
      break;
    case "Halo type":
      ring(0, 0, 404, 164, -0.14, a);
      ring(0, 0, 403, 163, 0.14, b, ink, 2);
      firstLine(lead, 0, -62, 64, 522, note, accent, a);
      lastLine(end, 0, 42, 143, 620, alt, ink, b);
      star(358, -102, 25 * d);
      break;
    case "Bias cut":
      c.save();
      c.rotate(-0.12);
      firstLine(lead, -60 - 280 * (1 - a), -78, 123, 704, font, ink, a);
      box(-322, 5, 726 * b, 139, accent);
      reveal(-322, 5, 726 * b, 139, () =>
        lastLine(end, 40 + 210 * (1 - b), 72, 130, 660, font, paper),
      );
      c.restore();
      break;
    case "Grid shift":
      line([0, -155, 0, -155 + 310 * b], accent, 3);
      firstLine(lead, -202 * b, 0, 197 - 78 * b, 766 - 418 * b, font, ink, a);
      box(14, -102, 396 * d, 204, accent);
      reveal(14, -102, 396 * d, 204, () =>
        lastLine(end, 212, 0, 105, 349, alt, paper),
      );
      break;
    case "Headline pop":
    case "Staircase":
    case "Step cut":
      parts.forEach((part, i) => {
        const t =
          name === "Step cut" ? Number(time >= i * 0.19) : ease(i * 0.17, 0.34);
        const pos = i - (parts.length - 1) / 2;
        const x = name === "Staircase" ? pos * 104 : i % 2 ? 60 : -60;
        const cy = pos * 135;
        if (name === "Step cut")
          box(-348, cy - 62, 696 * t, 124, i % 2 ? accent : paper);
        const big = /^\d+[.!?]?$/.test(part);
        phrase(i)(
          part,
          x,
          cy + 55 * (1 - t),
          (big ? 174 : 129) * (t + 0.12 * Math.sin(t * pi)),
          name === "Step cut" ? 540 : 614,
          i === 1 && !big ? alt : font,
          name === "Step cut" ? (i % 2 ? paper : ink) : i % 2 ? accent : ink,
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
    case "Paper portrait":
      c.save();
      c.translate(-235 - 178 * (1 - a), 0);
      c.rotate(-0.085);
      photo(0, 0, 0, 273, 350, 0, 15);
      c.restore();
      c.save();
      c.translate(400 * (1 - b), 0);
      c.fillStyle = "#fff9eb";
      c.beginPath();
      c.moveTo(-106, -152);
      c.lineTo(406, -152);
      c.lineTo(406, 152);
      for (let i = 0; i <= 34; i++)
        c.lineTo(406 - i * 15, 153 + 10 * Math.sin(i * 4));
      c.fill();
      firstLine(lead, 150, -51, 65, 444, note, "#222735", b);
      lastLine(end, 150, 49, 110, 450, alt, "#222735", d);
      c.restore();
      break;
    case "Photo fan":
      for (const i of [0, 2, 1])
        photo(
          i,
          (i - 1) * 189 * b,
          -87 + (i === 1 ? 0 : 31) + 370 * (1 - a),
          148 + 22 * a,
          203,
          (i - 1) * 0.22 * b,
          10,
        );
      if (trio) photoCaption();
      else type(text, 0, 163, 100, 793, script, ink, d, -0.045);
      break;
    case "Split cover":
      box(-412, -159, 412, 318 * a, paper, 0.91);
      box(0, 159, 412, -318 * b, accent);
      firstLine(lead, -205, 70 * (1 - b), 113, 370, font, ink, b);
      lastLine(end, 204, -70 * (1 - d), 139, 362, alt, paper, d);
      break;
    case "Marker swipe":
      firstLine(lead, 0, -75, 118, 760, font, ink, a);
      c.save();
      c.rotate(-0.043);
      box(-378, 14, 756 * b, 122, accent, 0.91);
      box(-389, 25, 750 * b, 117, accent, 0.52);
      lastLine(end, 0, 72, 118, 696, font, paper, d);
      c.restore();
      break;
    case "Iris cover":
      c.save();
      c.beginPath();
      c.arc(-205, 0, 172 * a, 0, 2 * pi);
      c.clip();
      photo(0, -205, 0, 350, 350);
      c.restore();
      ring(-205, 0, 187, 187, 0, b);
      firstLine(lead, 183, -51, 65, 386, note, accent, b);
      lastLine(end, 187, 49, 125, 402, alt, ink, d);
      break;
    case "Margin notes":
      firstLine(lead, -55, 41, 154, 706, font, ink, a);
      lastLine(end, 136, -115, 111, 470, script, accent, b, -0.1);
      reveal(-340, -175, 390 * d, 160, () => {
        c.strokeStyle = accent;
        c.lineWidth = 5;
        c.beginPath();
        c.moveTo(-109, -106);
        c.quadraticCurveTo(-243, -159, -289, -33);
        c.stroke();
        line([-301, -71, -289, -33, -253, -57]);
      });
      break;
    case "Focus pull":
    case "Soft focus":
      c.save();
      if (a < 0.998) c.filter = "blur(" + 12 * (1 - a) * unit + "px)";
      if (trio)
        parts.forEach((part, i) =>
          phrase(i)(
            part,
            0,
            (i - (n - 1) / 2) * 86,
            i === 0 && three ? 56 : 89,
            720,
            font,
            i === n - 1 ? accent : ink,
            a,
            0,
            22 * (1 - b),
          ),
        );
      else
        type(
          text,
          0,
          0,
          125,
          735,
          name === "Soft focus" ? alt : font,
          ink,
          a,
          0,
          32 * (1 - b),
        );
      c.restore();
      if (name === "Focus pull")
        for (const side of [-1, 1])
          for (const v of [-1, 1]) {
            const x = side * (407 + 46 * (1 - b)),
              cy = v * (149 + 33 * (1 - b));
            line([x - side * 70, cy, x, cy, x, cy - v * 54], accent, 4);
          }
      break;
    case "Film strip":
      c.save();
      c.translate(740 * (1 - a), trio ? -51 : -52);
      if (trio) c.scale(0.87, 0.76);
      c.rotate(-0.065);
      box(-390, -148, 780, 296, "#141314");
      for (let i = 0; i < 3; i++) photo(i, (i - 1) * 252, 0, 238, 218);
      for (let i = 0; i < 22; i++)
        for (const k of [-1, 1])
          box(-379 + i * 35, k * 129 - 6, 19, 12, "#f2eadb");
      c.restore();
      if (trio) photoCaption();
      else type(text.toUpperCase(), 0, 166, 72, 778, note, ink, b, 0, 4);
      break;
    case "Pen loop":
      firstLine(lead, 0, -93, 92, 751, font, ink, a);
      lastLine(end, 0, 59, 133, 639, alt, ink, b);
      ring(0, 63, 388, 111, -0.045, d, accent, 6);
      ring(4, 68, 396, 109, -0.07, f * 0.43, accent, 3);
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
      ring(0, 0, 251 * a, 158 * a, -0.2, 1, "#f3aab538", 97);
      firstLine(lead, 0, -79, 76, 601, alt, ink, a);
      lastLine(end, 0, 42, 141, 728, serif, ink, b);
      break;
    case "Off centre":
      firstLine(lead, -91, -55, 147, 609, font, ink, a);
      lastLine(end, 142, 70 + 72 * (1 - b), 111, 487, alt, accent, b);
      break;
    case "New classic":
      for (const k of [-1, 1])
        line([-369 * a, 152 * k, 369 * a, 152 * k], accent, 3);
      firstLine(lead.toUpperCase(), 0, -65, 49, 688, note, ink, a, 0, 8);
      lastLine(end, 0, 42, 151, 736, serif, ink, b);
      break;
    case "Afterthought":
      firstLine(lead, -42, -55, 122, 707, font, ink, a);
      lastLine(end, 112, 89, 111, 542, script, accent, d, -0.12);
      line([0, 175, 360 * f, 143], accent, 3);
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
