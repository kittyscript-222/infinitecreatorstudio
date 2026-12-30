import type { Draft } from "./ai/model";
import { layoutAt } from "./draft-edits";

import { covers, scenes, type Cover } from "./carousel-templates";

type Context = CanvasRenderingContext2D;
type Deck = Pick<Draft, "style" | "lines" | "mode">;
const serif = '"Instrument Serif",serif',
  sans = '"Inter Variable",sans-serif';
const script = '"Caveat",cursive';
export async function loadArtFonts() {
  await Promise.all(
    [serif, "italic 1px " + serif, script, sans, "800 1px " + sans].map(
      (font) =>
        document.fonts
          .load(font.includes("px") ? font : "1px " + font)
          .catch(() => []),
    ),
  );
}

// A deliberate line break lets the author choose the exact feature phrase.
// Automatic emphasis preserves the order and spelling of every word.
export function headline(text: string) {
  const parts = text
    .trim()
    .split(/\n+/)
    .map((v) => v.trim())
    .filter(Boolean);
  if (parts.length > 2) return [parts[0], parts[1], parts.slice(2).join(" ")];
  if (parts.length === 2) return ["", parts[0], parts[1]];
  const words = text.trim().split(/\s+/);
  if (words.length < 3) return ["", text.trim(), ""];
  const number = words.findIndex((w) => /^\d/.test(w));
  const index =
    number >= 0
      ? number
      : words.reduce(
          (best, w, i) =>
            w.replace(/[^\p{L}]/gu, "").length >
            words[best].replace(/[^\p{L}]/gu, "").length
              ? i
              : best,
          0,
        );
  const stop = index + (number >= 0 ? 2 : 1);
  return [
    words.slice(0, index).join(" "),
    words.slice(index, stop).join(" "),
    words.slice(stop).join(" "),
  ];
}

function wrap(c: Context, copy: string, width: number) {
  const rows: string[] = [];
  let line = "";
  for (const word of copy.split(/\s+/)) {
    const next = line ? line + " " + word : word;
    if (c.measureText(next).width <= width) {
      line = next;
      continue;
    }
    if (line) rows.push(line);
    line = "";
    for (const ch of word) {
      if (line && c.measureText(line + ch).width > width) {
        rows.push(line);
        line = "";
      }
      line += ch;
    }
  }
  if (line) rows.push(line);
  return rows;
}

function spark(c: Context, x: number, y: number, r: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(x, y - r);
  for (const [dx, dy] of [
    [0.72, 0],
    [0, 1],
    [-0.72, 0],
    [0, -1],
  ])
    c.quadraticCurveTo(x, y, x + dx * r, y + dy * r);
  c.fill();
}

function sticker(c: Context, x: number, y: number, ink: string) {
  c.save();
  c.translate(x, y);
  c.rotate(-0.21);
  c.strokeStyle = ink;
  c.lineCap = "round";
  c.lineWidth = 7;
  c.beginPath();
  c.moveTo(1, 35);
  c.bezierCurveTo(-90, -38, -8, -64, 0, -10);
  c.bezierCurveTo(31, -72, 84, -26, 1, 35);
  c.stroke();
  c.restore();
}

function rounded(
  c: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

const pink = "#f69abb",
  gold = "#ffe775",
  blue = "#2896ff",
  white = "#fff",
  black = "#181715";
const fonts = {
  roman: "400 |px " + serif,
  italic: 'italic 400 |px "Instrument Italic",' + serif,
  pen: "600 |px " + script,
  regular: "400 |px " + sans,
  medium: "600 |px " + sans,
  bold: "800 |px " + sans,
  heavy: "900 |px " + sans,
};
type Face = keyof typeof fonts;
function circle(c: Context, x: number, y: number, r: number, fill: string) {
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fillStyle = fill;
  c.fill();
}
function flower(c: Context, x: number, y: number, r: number) {
  c.save();
  c.translate(x, y);
  c.rotate(0.25);
  for (let j = 0; j < 6; j++) {
    c.rotate(Math.PI / 3);
    c.beginPath();
    c.ellipse(0, -r * 0.58, r * 0.27, r * 0.49, 0, 0, Math.PI * 2);
    c.fillStyle = j % 2 ? "#ffa4bf" : "#f785a8";
    c.fill();
  }
  circle(c, 0, 0, r * 0.27, gold);
  c.restore();
}
function cursor(c: Context, x: number, y: number, scale: number, fill = white) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.beginPath();
  c.moveTo(0, 0);
  for (const [a, b] of [
    [6, 26],
    [12, 19],
    [20, 29],
    [25, 25],
    [17, 15],
    [26, 12],
  ])
    c.lineTo(a, b);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = black;
  c.lineWidth = 1.2;
  c.stroke();
  c.restore();
}
function select(
  c: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  color = white,
) {
  c.strokeStyle = color;
  c.lineWidth = 0.85;
  c.strokeRect(x, y, w, h);
  for (const a of [x, x + w])
    for (const b of [y, y + h]) {
      c.fillStyle = color;
      c.fillRect(a - 3, b - 3, 6, 6);
    }
}
function folder(c: Context, x: number, y: number, paper: string) {
  rounded(c, x + 1, y, 19, 9, 2, paper);
  rounded(c, x, y + 4, 42, 26, 3, paper);
  c.fillStyle = "#fff6";
  c.fillRect(x + 1, y + 5, 40, 2);
  const g = c.createLinearGradient(x, y + 7, x, y + 30);
  g.addColorStop(0, "#fff4");
  g.addColorStop(1, "#0002");
  c.fillStyle = g;
  c.fillRect(x, y + 8, 42, 20);
}
function hearts(c: Context, x: number, y: number) {
  c.save();
  c.translate(x, y);
  c.scale(0.31, 0.39);
  sticker(c, 0, 0, "#db6288");
  sticker(c, 4, -5, pink);
  c.restore();
}
function line(
  c: Context,
  x: number,
  y: number,
  end: number,
  color: string,
  width = 1.4,
) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(end, y);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}
function shadow(c: Context, alpha = 0.42) {
  c.shadowColor = "rgba(0,0,0," + alpha + ")";
  c.shadowBlur = 10;
  c.shadowOffsetY = 3;
}
function paintPhoto(
  c: Context,
  photo: HTMLImageElement,
  slot: number,
  story: boolean,
  fx: number,
  fy: number,
) {
  const y = [2, 478, 930, 1401];
  const top = y[Math.floor(slot / 3)];
  const sx = slot < 0 ? 0 : (slot % 3) * 374 + 2,
    sy = slot < 0 ? 0 : top;
  const sw = slot < 0 ? photo.width : 370,
    sh = slot < 0 ? photo.height : y[Math.floor(slot / 3) + 1] - top - 4;
  const h = story ? 640 : 450;
  const scale = Math.max(360 / sw, h / sh);
  const w = 360 / scale,
    crop = h / scale;
  c.drawImage(
    photo,
    sx + ((sw - w) * fx) / 100,
    sy + ((sh - crop) * fy) / 100,
    w,
    crop,
    0,
    story ? -95 : 0,
    360,
    h,
  );
}

// Fit actual glyph bounds into the design, including script ascenders and
// descenders. Layout coordinates are in a 360 x 450 artboard.
export function drawArt(
  c: Context,
  d: Deck,
  i: number,
  kind: Cover,
  upload?: HTMLImageElement,
  atlas?: HTMLImageElement,
  story = false,
) {
  const layout = layoutAt(d, i);
  const { focusX = 50, focusY = 50, scene, position, shade } = layout;
  const slot =
    scene && atlas ? scenes.indexOf(scene) : upload ? -1 : covers.indexOf(kind);
  const photo = slot === -1 ? upload : atlas;
  const light = kind === "Notebook";
  const [lead, title, tail] = headline(d.lines[i]);
  const scale = Math.min(1.35, Math.max(0.6, layout.size / 92));
  let rows = 0,
    smallest = Infinity;
  c.save();
  c.scale(3, 3);
  if (story) c.translate(0, 95);
  const background = () => {
    if (photo) paintPhoto(c, photo, slot, story, focusX, focusY);
  };
  background();
  const veil = light
    ? 0
    : Math.max(
        0,
        Math.min(0.64, (shade - 67) / 100 + (slot < 0 ? 0.26 : 0.08)),
      );
  c.fillStyle = light
    ? slot === 2
      ? "#ffffff22"
      : "#ffffffbf"
    : "rgba(0,0,0," + veil + ")";
  c.fillRect(0, -95, 360, 640);
  if (!photo && !light) {
    const tones: Record<Cover, [string, string]> = {
      "Big number": ["#625e59", "#242424"],
      Wishlist: ["#8f8475", "#1a1816"],
      Notebook: ["#fff", "#f2efec"],
      "Photo dump": ["#334e70", "#273246"],
      "Camera roll": ["#dfbd9c", "#302537"],
      "Photo Booth": ["#716b58", "#3c3831"],
      "Digital reset": ["#4e301f", "#150f0b"],
      "Story ideas": ["#0f1010", "#3f3b3a"],
      "Sticky note": ["#958a77", "#423c38"],
    };
    const gradient = c.createLinearGradient(0, 0, 0, 450);
    gradient.addColorStop(0, tones[kind][0]);
    gradient.addColorStop(1, tones[kind][1]);
    c.fillStyle = gradient;
    c.fillRect(0, -95, 360, 640);
  }
  if (!photo && light) {
    c.fillStyle = "#f3f0ec";
    c.fillRect(0, -95, 360, 640);
  }
  const ink = light ? black : white;
  function text(
    copy: string,
    face: Face,
    x: number,
    y: number,
    w: number,
    h: number,
    max: number,
    align: "left" | "center" | "right" = "center",
    color = ink,
    tracking = 0,
    mark?: string,
  ) {
    if (!copy) return;
    c.save();
    if (!light && color === white) shadow(c, 0.48);
    let n = Math.round(max * 2) / 2,
      lines: string[] = [];
    const apply = () => {
      c.font = fonts[face].replace("|", String(n));
      c.letterSpacing = n * tracking * 0.74 + "px";
    };
    for (; n >= 6; n -= 0.5) {
      apply();
      lines = wrap(c, copy, w);
      if (lines.length * n * 1.04 <= h + 1) break;
    }
    n = Math.max(6, n);
    apply();
    const step = Math.min(h / Math.max(1, lines.length), n * 1.04);
    const axis = align === "center" ? x + w / 2 : align === "right" ? x + w : x;
    c.textAlign = align;
    c.textBaseline = "alphabetic";
    for (const [j, s] of lines.entries()) {
      const m = c.measureText(s),
        mid = y + h / 2 + (j - (lines.length - 1) / 2) * step;
      const base =
        mid + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      const start =
        align === "left"
          ? axis
          : align === "right"
            ? axis - m.width
            : axis - m.width / 2;
      if (mark) {
        c.save();
        c.shadowColor = "transparent";
        c.fillStyle = mark;
        c.fillRect(start - 3, mid - step * 0.46, m.width + 6, step * 0.98);
        c.restore();
      }
      c.fillStyle = color;
      c.fillText(s, axis, base, w);
    }
    rows += lines.length;
    smallest = Math.min(n, smallest);
    c.restore();
  }
  function tiny(
    s: string,
    x: number,
    y: number,
    w: number,
    n = 9,
    color = white,
    face: Face = "medium",
    align: "left" | "center" | "right" = "center",
  ) {
    c.save();
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = "middle";
    c.font = fonts[face].replace("|", String(n));
    c.fillText(s, x, y, w);
    c.restore();
  }
  function label(s: string, x: number, y: number, w: number, color = blue) {
    rounded(c, x, y, w, 14, 1, color);
    tiny(s, x + w / 2, y + 7, w - 7, 7);
  }
  function stars(x: number, y: number, r = 14) {
    spark(c, x, y, r, gold);
    spark(c, x + r * 0.75, y - r * 0.7, r * 0.48, "#fff4aa");
    spark(c, x - r * 0.85, y + r * 0.45, r * 0.37, gold);
  }
  const byline = d.style.byline ?? "Creator Studio";
  function topBar() {
    if (!byline.trim()) return;
    circle(c, 117, 26, 9, black);
    tiny("∞", 117, 25, 15, 14);
    tiny(byline.toUpperCase(), 131, 24, 75, 7, ink, "bold", "left");
    tiny("digital creator", 131, 31, 66, 5.5, ink, "regular", "left");
    label("Follow", 204, 19, 48);
    tiny("•••", 330, 27, 18, 10, ink);
  }
  function file(x: number, y: number, name: string, fill: string) {
    c.save();
    shadow(c, 0.18);
    folder(c, x, y, fill);
    tiny(name, x + 21, y + 38, 78, 7, ink);
    c.restore();
  }
  function tilt(x: number, y: number, angle: number, fn: () => void) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    fn();
    c.restore();
  }
  // Long copy gets its own reading area so the display headline and every
  // remaining word stay legible, even on an imported 240-character slide.
  const reading =
    d.lines[i].trim().length > 88 ||
    title.length > 34 ||
    lead.length > 40 ||
    tail.length > 62;
  if (reading) {
    const note = light || kind === "Photo Booth" || kind === "Sticky note";
    const y = position === "top" ? 41 : position === "bottom" ? 135 : 88;
    if (note) {
      c.save();
      shadow(c, 0.28);
      rounded(c, 21, y, 318, 286, kind === "Photo Booth" ? 17 : 1, "#fffdf7f5");
      c.restore();
      hearts(c, 313, y + 7);
    } else {
      c.fillStyle = "#0008";
      c.fillRect(0, -95, 360, 640);
      stars(42, y - 9);
    }
    const fg = note ? black : white;
    const copy = d.lines[i].trim().replace(/\s+/g, " ");
    const split = copy.indexOf(
      " ",
      Math.min(20, Math.floor(copy.length * 0.2)),
    );
    const cut =
      split < 0 || split > 57
        ? Array.from(copy).slice(0, 34).join("").length
        : split;
    const align = layout.alignment;
    text(
      copy.slice(0, cut),
      "roman",
      40,
      y + 15,
      280,
      88,
      57 * scale,
      align,
      fg,
      -0.045,
    );
    line(c, 40, y + 112, 112, pink, 5);
    text(
      copy.slice(cut).trim(),
      "medium",
      41,
      y + 125,
      278,
      145,
      23 * scale,
      align,
      fg,
      -0.025,
    );
  } else {
    switch (kind) {
      case "Big number": {
        topBar();
        text(
          lead,
          "medium",
          103,
          74,
          221,
          24,
          20 * scale,
          "right",
          white,
          -0.055,
        );
        if (lead) line(c, 115, 97, 324, white);
        text(
          title,
          "roman",
          17,
          93,
          326,
          132,
          153 * scale,
          "center",
          white,
          -0.079,
        );
        // Repaint only the foreground head in the built-in overhead shot.
        if (slot === 0 && photo && focusX === 50 && focusY === 50 && !story) {
          c.save();
          c.beginPath();
          c.moveTo(212, 255);
          c.bezierCurveTo(221, 207, 248, 205, 265, 211);
          c.bezierCurveTo(299, 199, 333, 220, 329, 278);
          c.lineTo(218, 280);
          c.clip();
          background();
          c.restore();
        }
        stars(89, 84, 13);
        flower(c, 333, 169, 10);
        select(c, 211, 200, 75, 53);
        cursor(c, 279, 243, 0.64, blue);
        if (byline.trim()) label(byline, 290, 258, 63);
        const at = tail.length < 54 ? tail.indexOf(", ") : -1;
        const highlighted = at > 0 ? tail.slice(0, at + 1) : tail;
        text(
          highlighted,
          "medium",
          42,
          220,
          167,
          at > 0 ? 55 : 112,
          21 * scale,
          "left",
          white,
          -0.045,
          "#dc638cce",
        );
        if (at > 0) {
          text(
            tail.slice(at + 1),
            "medium",
            42,
            275,
            155,
            24,
            15 * scale,
            "left",
            white,
            -0.04,
          );
          line(c, 42, 297, 181, white);
        }
        break;
      }
      case "Wishlist": {
        c.save();
        shadow(c, 0.36);
        rounded(c, 248, -10, 103, 139, 10, "#fffc");
        c.restore();
        tiny("12:22 AM", 258, 13, 66, 8, black, "regular", "left");
        ["Reply", "Save", "Forward", "Unsend"].forEach((s, j) => {
          tiny(
            s,
            257,
            34 + j * 26,
            63,
            11,
            j === 3 ? "#b23752" : black,
            "medium",
            "left",
          );
          line(c, 248, 46 + j * 26, 351, "#93939361", 0.7);
        });
        tiny("↩", 333, 34, 17, 15, black);
        tiny("↓", 333, 60, 15, 17, black);
        tiny("➤", 333, 86, 14, 13, black);
        tiny("×", 333, 112, 12, 15, "#ad3052");
        hearts(c, 76, 57);
        hearts(c, 159, 86);
        hearts(c, 196, 199);
        text(
          lead,
          "roman",
          206,
          227,
          76,
          44,
          39 * scale,
          "right",
          white,
          -0.038,
        );
        text(
          title,
          "italic",
          8,
          259,
          331,
          99,
          116 * scale,
          "center",
          white,
          -0.055,
        );
        text(
          tail,
          "medium",
          55,
          346,
          251,
          46,
          37 * scale,
          "right",
          white,
          -0.048,
        );
        stars(313, 335, 11);
        stars(65, 379, 8);
        flower(c, 325, 366, 6);
        break;
      }
      case "Notebook": {
        for (let n = -3; n < 27; n++) {
          const y = n * 22 + 9;
          circle(c, 11, y, 4.2, "#60605d");
          rounded(c, -5, y - 2.8, 18, 6, 3, "#6b6b6a");
          rounded(c, -3, y - 2, 15, 2, 1, "#b5b5b3");
        }
        topBar();
        text(
          lead,
          "italic",
          84,
          44,
          186,
          36,
          31 * scale,
          "center",
          black,
          -0.034,
        );
        text(
          title,
          "pen",
          55,
          65,
          259,
          89,
          88 * scale,
          "center",
          black,
          -0.055,
        );
        text(
          tail,
          "roman",
          43,
          130,
          284,
          65,
          68 * scale,
          "center",
          black,
          -0.059,
        );
        hearts(c, 63, 198);
        hearts(c, 39, 229);
        file(68, 226, "DESIGN FILES", "#aaa9a4");
        file(284, 267, "SAVED", "#b0afaa");
        tilt(294, 77, 0.22, () => {
          c.strokeStyle = "#d8728f";
          c.lineWidth = 2;
          c.beginPath();
          c.arc(0, 0, 14, 0.22, Math.PI - 0.22);
          c.stroke();
          tiny("•  •", 0, -5, 20, 12, "#d8728f");
        });
        tilt(83, 346, -0.17, () => {
          tiny("save these", 0, -12, 97, 21, black, "pen");
          tiny("for later!", 0, 6, 90, 20, black, "pen");
        });
        cursor(c, 100, 243, 0.55);
        break;
      }
      case "Photo dump": {
        if (title.length > 12 || lead.length > 6 || tail.length > 8) {
          rounded(c, 114, 117, 132, 22, 10, white);
          tiny(
            "Copy    |    Select All    |    Share",
            180,
            128,
            119,
            8,
            black,
          );
          text(lead, "italic", 38, 140, 283, 48, 32 * scale);
          text(
            title,
            "heavy",
            31,
            188,
            298,
            92,
            70 * scale,
            "center",
            white,
            -0.063,
          );
          text(tail, "bold", 60, 285, 240, 58, 22 * scale);
          stars(49, 282, 12);
          flower(c, 318, 164, 9);
          break;
        }
        tilt(182, 230, 0.048, () => {
          c.save();
          shadow(c, 0.38);
          rounded(c, -64, -109, 128, 20, 9, white);
          c.restore();
          tiny("Copy   |   Select All   |   Share", 0, -99, 114, 8, black);
          const chars = Array.from(title);
          const len = Math.ceil(chars.length / 3);
          const chunks =
            chars.length > 4
              ? [
                  chars.slice(0, len - 1).join(""),
                  chars.slice(len - 1, 2 * len - 1).join(""),
                  chars.slice(2 * len - 1).join(""),
                ]
              : [title];
          const step = chunks.length === 1 ? 98 : 57;
          if (lead)
            text(lead, "italic", -125, -74, 54, 30, 24 * scale, "right");
          chunks.forEach((v, j) =>
            text(
              v,
              "heavy",
              -59,
              -88 + step * j,
              142,
              step + 17,
              79 * scale,
              "left",
              white,
              -0.08,
            ),
          );
          text(
            tail,
            "heavy",
            53,
            66,
            83,
            25,
            17 * scale,
            "left",
            white,
            -0.045,
          );
          stars(-66, 95, 12);
          flower(c, 76, -66, 8);
        });
        break;
      }
      case "Camera roll": {
        text(lead, "pen", 56, 253, 245, 45, 33 * scale);
        text(
          title,
          "italic",
          13,
          277,
          331,
          102,
          108 * scale,
          "center",
          white,
          -0.062,
        );
        text(
          tail,
          "medium",
          36,
          367,
          288,
          38,
          23 * scale,
          "center",
          white,
          -0.04,
        );
        hearts(c, 286, 262);
        stars(47, 348, 12);
        break;
      }
      case "Photo Booth": {
        c.save();
        shadow(c, 0.32);
        rounded(c, 28, 49, 208, 210, 5, white);
        c.restore();
        c.save();
        c.beginPath();
        c.rect(28, 64, 208, 171);
        c.clip();
        c.translate(27, -7);
        c.scale(0.74, 0.74);
        background();
        c.restore();
        ["#ed685e", "#f4bf4b", "#65bf65"].forEach((v, j) =>
          circle(c, 37 + 9 * j, 56, 3.1, v),
        );
        tiny("Photo Booth", 133, 56, 89, 8, black);
        rounded(c, 124, 241, 17, 11, 2, black);
        circle(c, 132, 246, 3, white);
        rounded(c, 211, 82, 132, 56, 7, white);
        circle(c, 277, 81, 12, "#ede4dd");
        flower(c, 277, 81, 7);
        text(
          lead,
          "bold",
          217,
          89,
          120,
          23,
          11 * scale,
          "center",
          black,
          -0.026,
        );
        rounded(c, 219, 113, 116, 17, 4, "#f1f1f1");
        tiny("Type something…", 276, 122, 106, 7, "#676767");
        file(268, 157, "My ideas", "#f9aedb");
        file(285, 211, "Drafts", "#e694d1");
        cursor(c, 310, 222, 0.8);
        text(
          title,
          "bold",
          25,
          267,
          300,
          43,
          32 * scale,
          "left",
          white,
          -0.055,
        );
        const items =
          tail
            .match(/[^.!?]+[.!?]*/g)
            ?.map((v) => v.trim())
            .filter(Boolean) ?? [];
        if (items.length > 3)
          items.splice(2, items.length - 2, items.slice(2).join(" "));
        for (const [k, item] of items.entries()) {
          const y = 317 + 38 * k;
          rounded(c, 56, y, 278, 33, 16, "#fffffff5");
          circle(c, 76, y + 16.5, 7, "#ec8cbb");
          circle(c, 76, y + 16.5, 5.5, white);
          text(
            item,
            "medium",
            91,
            y + 2,
            226,
            29,
            13 * scale,
            "left",
            black,
            -0.03,
          );
        }
        break;
      }
      case "Digital reset": {
        text(
          lead,
          "medium",
          42,
          233,
          276,
          35,
          16 * scale,
          "center",
          white,
          0.08,
        );
        text(
          title,
          "heavy",
          31,
          262,
          298,
          98,
          43 * scale,
          "center",
          white,
          -0.061,
        );
        tilt(168, 386, -0.09, () =>
          text(
            tail,
            "pen",
            -130,
            -49,
            260,
            92,
            84 * scale,
            "center",
            white,
            -0.057,
          ),
        );
        flower(c, 29, 274, 8);
        stars(292, 315, 10);
        break;
      }
      case "Story ideas": {
        topBar();
        text(lead, "roman", 54, 36, 79, 60, 64 * scale, "right", white, -0.04);
        text(
          title,
          "italic",
          9,
          86,
          222,
          132,
          138 * scale,
          "center",
          white,
          -0.07,
        );
        if (
          slot === 7 &&
          photo &&
          !story &&
          focusX === 50 &&
          focusY === 50 &&
          title.length <= 7
        ) {
          c.save();
          c.beginPath();
          c.moveTo(213, 225);
          c.lineTo(225, 167);
          c.lineTo(220, 155);
          c.lineTo(225, 151);
          c.lineTo(219, 145);
          c.lineTo(228, 134);
          c.lineTo(227, 127);
          c.lineTo(235, 114);
          c.bezierCurveTo(247, 93, 280, 108, 288, 138);
          c.lineTo(307, 221);
          c.closePath();
          c.clip();
          background();
          c.restore();
        }
        const [badge, ...rest] = tail.split(/\s+/);
        if (badge)
          tilt(105, 206, -0.13, () => {
            rounded(c, -62, -25, 124, 50, 25, "#d8598a");
            text(
              badge,
              "italic",
              -53,
              -25,
              106,
              50,
              46 * scale,
              "center",
              white,
              -0.044,
            );
          });
        text(
          rest.join(" "),
          "bold",
          44,
          247,
          154,
          66,
          23 * scale,
          "left",
          white,
          -0.046,
        );
        stars(29, 168, 12);
        break;
      }
      case "Sticky note": {
        select(c, 118, 100, 126, 72);
        rounded(c, 260, 158, 40, 27, 14, "#fff");
        tiny("•••", 280, 172, 23, 12, black);
        c.beginPath();
        c.moveTo(273, 181);
        c.lineTo(273, 190);
        c.lineTo(283, 181);
        c.fill();
        text(
          lead,
          "medium",
          61,
          188,
          227,
          27,
          19 * scale,
          "center",
          white,
          -0.05,
        );
        if (lead) line(c, 91, 212, 262, white);
        text(
          title,
          "heavy",
          30,
          204,
          301,
          73,
          65 * scale,
          "center",
          white,
          -0.075,
        );
        stars(24, 234, 14);
        flower(c, 332, 244, 12);
        if (tail)
          tilt(259, 332, -0.092, () => {
            c.save();
            shadow(c, 0.38);
            c.fillStyle = "#faf9f3";
            c.fillRect(-78, -32, 156, 64);
            c.restore();
            select(c, -77, -31, 154, 62, black);
            text(
              tail,
              "medium",
              -69,
              -27,
              138,
              54,
              20 * scale,
              "center",
              black,
              -0.06,
            );
            cursor(c, 66, 22, 0.56);
          });
        break;
      }
    }
  }
  c.restore();
  return {
    font: Number.isFinite(smallest)
      ? Math.round(smallest * 3)
      : Math.round(layout.size),
    rows,
  };
}
