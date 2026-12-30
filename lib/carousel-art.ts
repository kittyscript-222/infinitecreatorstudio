import type { Draft } from "./ai/model";
import { layoutAt } from "./draft-edits";
import { contrast } from "./design";
import type { Composition } from "./carousel-templates";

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

function arrow(c: Context, ink: string) {
  c.strokeStyle = ink;
  c.lineWidth = 5;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(891, 1244);
  c.lineTo(996, 1244);
  c.moveTo(968, 1220);
  c.lineTo(996, 1244);
  c.lineTo(968, 1268);
  c.stroke();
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

function strip(
  c: Context,
  img: HTMLImageElement | undefined,
  accent: string,
  focusX: number,
  focusY: number,
) {
  for (let j = 0; j < 3; j++) {
    c.save();
    c.translate(202 + j * 338, 308 + (j === 1 ? -29 : 0));
    c.rotate([-0.095, 0.055, -0.035][j]);
    c.shadowColor = "#140a062e";
    c.shadowBlur = 22;
    c.shadowOffsetY = 9;
    c.fillStyle = "white";
    c.fillRect(-167, -193, 334, 386);
    c.shadowColor = "transparent";
    if (img) {
      const size = Math.min(img.width, img.height) * [0.65, 0.98, 0.46][j];
      c.drawImage(
        img,
        (img.width - size) * [0.03, focusX / 100, 0.68][j],
        (img.height - size) * [0.2, focusY / 100, 0.22][j],
        size,
        size,
        -154,
        -180,
        308,
        308,
      );
    } else {
      c.fillStyle = accent;
      c.globalAlpha = [0.2, 0.95, 0.4][j];
      c.fillRect(-154, -180, 308, 308);
      c.globalAlpha = 1;
      c.fillStyle = j === 1 ? "white" : accent;
      c.font = "italic 234px " + serif;
      c.textAlign = "center";
      c.fillText("0" + (j + 1), 0, 45);
    }
    c.fillStyle = "#26221f";
    c.textAlign = "center";
    c.font = "33px " + script;
    c.fillText("0" + (j + 1), 0, 171);
    c.restore();
  }
  c.save();
  c.translate(528, 97);
  c.rotate(-0.08);
  c.fillStyle = "#eddabecc";
  c.fillRect(-101, -26, 202, 52);
  c.restore();
}

export function drawArt(
  c: Context,
  d: Deck,
  i: number,
  kind: Exclude<Composition, "Classic">,
  img?: HTMLImageElement,
) {
  const {
    size,
    alignment,
    position,
    focusX = 50,
    focusY = 50,
  } = layoutAt(d, i);
  const [paper, ink, accent] = d.style.palette;
  const notes = kind === "Notebook",
    photos = kind === "Photo strip",
    chat = kind === "Message",
    selected = kind === "Highlight";
  const solid = notes || photos;
  const dark = !!img && !solid;
  const foreground = dark ? "#ffffff" : ink;
  const color = contrast([paper, accent]) >= 2.5 ? accent : ink;
  const left = notes ? 182 : chat ? 145 : 100;
  const width = 1080 - left - (notes ? 95 : left);
  const center = alignment === "center";
  const x = center ? left + width / 2 : left;

  const top = photos ? 565 : chat ? 300 : 218;
  const bottom = chat ? 1070 : 1140;
  if (solid) {
    c.fillStyle = paper;
    c.fillRect(0, 0, 1080, 1350);
    if (photos) strip(c, img, color, focusX, focusY);
    else {
      c.fillStyle = color;
      c.globalAlpha = 0.26;
      c.fillRect(140, 0, 3, 1350);
      for (let y = 190; y < 1350; y += 64) c.fillRect(0, y, 1080, 1.6);
      c.globalAlpha = 1;
      for (let y = 43; y < 1350; y += 79) {
        rounded(c, 45, y - 11, 26, 26, 12, "#242321");
        rounded(c, -9, y - 6, 70, 13, 6, "#a6a4a1");
        rounded(c, -9, y - 5, 63, 4, 2, "#ebeae5");
      }
      if (img) {
        c.save();
        c.translate(856, 112);
        c.rotate(0.09);
        c.fillStyle = "#fff";
        c.fillRect(-112, -83, 224, 182);
        const crop = Math.min(img.width / 208, img.height / 150) * 0.93;
        const w = 208 * crop,
          h = 150 * crop;
        c.drawImage(
          img,
          ((img.width - w) * focusX) / 100,
          ((img.height - h) * (d.style.layouts?.[i]?.focusY ?? 25)) / 100,
          w,
          h,
          -104,
          -75,
          208,
          150,
        );
        c.restore();
      }
    }
  }
  const [before, hero, after] = headline(d.lines[i]);
  const body =
    d.style.fonts === "Mono"
      ? "monospace"
      : d.style.fonts === "Serif"
        ? serif
        : sans;
  const face = notes
    ? "600 SIZEpx " + script
    : selected || chat
      ? "800 SIZEpx " + sans
      : photos
        ? "italic SIZEpx " + serif
        : "SIZEpx " + serif;
  function typeset(n: number) {
    const text = Math.max(18, Math.round(n * 0.68));
    const groups = [before, hero, after].map((part, j) => {
      const large = j === 1;
      let px = large ? Math.round(n * (selected || chat ? 1.64 : 2.38)) : text;
      const font = large ? face : "500 SIZEpx " + body;
      const use = () => (c.font = font.replace("SIZE", String(px)));
      use();
      if (large && part) {
        px = Math.max(
          text,
          Math.min(
            px,
            Math.floor((px * width) / Math.max(1, c.measureText(part).width)),
          ),
        );
        use();
      }
      const rows = wrap(c, part, width);
      const step = Math.ceil(px * (large ? 1.12 : 1.19));
      return {
        rows,
        step,
        font: c.font,
        px,
        height: rows.length ? step * rows.length + (large ? 44 : 0) : 0,
      };
    });
    return { groups, height: groups.reduce((sum, g) => sum + g.height, 0) };
  }
  let scale = Math.min(152, Math.round(size * 1.15));
  let result = typeset(scale);
  while (scale > 24 && result.height > bottom - top) {
    scale -= 2;
    result = typeset(scale);
  }
  const { groups, height } = result;
  const placement =
    position === "top" ? 0 : position === "bottom" ? 1 : dark ? 0.97 : 0.5;
  let y = top + (bottom - top - height) * placement;
  if (chat) {
    if (!dark) {
      c.shadowColor = "#1511212e";
      c.shadowBlur = 48;
      c.shadowOffsetY = 10;
    }
    rounded(c, 86, y - 93, 908, height + 167, 58, paper);
    c.beginPath();
    c.moveTo(170, y + height + 56);
    c.quadraticCurveTo(155, y + height + 108, 90, y + height + 114);
    c.lineTo(252, y + height + 63);
    c.fill();
    c.shadowColor = "transparent";
    for (let k = 0; k < 3; k++)
      rounded(c, 145 + k * 30, y - 56, 16, 16, 8, color);
    sticker(c, 914, y - 72, "#e8809b");
  }
  c.textAlign = center ? "center" : "left";
  c.textBaseline = "alphabetic";
  const textInk = chat ? ink : foreground;
  for (const [j, g] of groups.entries()) {
    const large = j === 1;
    c.font = g.font;
    if (large) y += 22;
    for (const line of g.rows) {
      const w = c.measureText(line).width;
      const start = center ? x - w / 2 : x;
      const base = y + (g.step - g.px) / 2 + g.px * 0.82;
      if (large && selected) {
        c.fillStyle = "#bcdfff";
        c.fillRect(start - 12, y + 2, w + 24, g.step - 4);
        c.strokeStyle = "#3284e3";
        c.lineWidth = 4;
        c.strokeRect(start - 12, y + 2, w + 24, g.step - 4);
        for (const [a, b] of [
          [start - 12, y + g.step - 2],
          [start + w + 12, y + 2],
        ])
          rounded(c, a - 12, b - 12, 24, 24, 12, "#3284e3");
      }
      if (large && notes) {
        c.fillStyle = accent;
        c.globalAlpha = 0.22;
        c.fillRect(start - 6, base - g.px * 0.28, w + 12, g.px * 0.31);
        c.globalAlpha = 1;
      }
      c.fillStyle =
        large && selected ? "#141c29" : large && chat ? color : textInk;
      if (dark && !chat && !(large && selected)) {
        c.shadowColor = "rgba(0,0,0,.48)";
        c.shadowBlur = 13;
        c.shadowOffsetY = 3;
      }
      c.fillText(line, x, base, width);
      c.shadowColor = "transparent";
      if (large && kind === "Cover") {
        c.strokeStyle = dark ? "#ffc3d3" : color;
        c.lineWidth = 6;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(start, base + 15);
        c.quadraticCurveTo(start + w * 0.56, base - 1, start + w, base + 13);
        c.stroke();
      }
      y += g.step;
    }
    if (large) y += 22;
  }
  if (!photos) {
    c.fillStyle = foreground;
    c.textAlign = "left";
    c.font = "600 29px " + sans;
    c.fillText(d.mode.toUpperCase(), left, 129);
    if (!chat) {
      spark(c, notes ? 642 : 927, 123, 55, dark ? "#ffdf73" : color);
      spark(c, notes ? 686 : 971, 85, 23, dark ? "#fff2c7" : color);
    }
  }
  if (notes) sticker(c, 837, 1210, color);
  if (photos) sticker(c, 331, 461, "#ea7497");
  c.fillStyle = foreground;
  c.textAlign = "left";
  c.font = "500 27px " + sans;
  c.fillText(
    String(i + 1).padStart(2, "0") +
      "  /  " +
      String(d.lines.length).padStart(2, "0"),
    left,
    1254,
  );
  if (i < d.lines.length - 1) arrow(c, foreground);
  return {
    font: Math.min(
      ...groups.filter((g) => g.rows.length).map((g) => g.px),
      groups[1].px,
    ),
    rows: groups.reduce((sum, g) => sum + g.rows.length, 0),
  };
}
