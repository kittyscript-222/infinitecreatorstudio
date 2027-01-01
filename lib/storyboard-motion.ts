import { crownTracker } from "./depth-hooks";
import { canvasTypeface, prepareTypeface } from "./typefaces";
import type { Pen, Section } from "./reel-art";

export const styles = [
  "Words behind my head",
  "Reels in a circle",
  "Five of me",
  "Rip the screen",
  "Views going up",
  "Out of my phone",
  "Throw a word",
  "New room",
  "Magazine cover",
  "Money coming in",
  "Reels like dominoes",
  "Break the glass",
  "Tiny me",
  "Comments flying in",
  "Rewind",
  "Recap wall",
  "Twin reels",
  "Reel carousel",
  "Type echo",
] as const;
export type Style = (typeof styles)[number];
export function isScene(name: string): name is Style {
  return styles.some((v) => v === name);
}
export function gallery(name: string) {
  return (
    name === "Twin reels" ||
    name === "Reel carousel" ||
    name === styles[1] ||
    name === styles[10] ||
    name === styles[15]
  );
}
export function guidance(name: Style) {
  if (gallery(name))
    return "Add up to five stills for the tiles. Without photos, tiles use recent frames. Play from the start for a full recap.";
  switch (name) {
    case "Views going up":
      return "Enter a number in the section text, such as 25,000 views. The counter stops at your number.";
    case "Money coming in":
      return "Enter your own amounts separated by / for animated payment cards. Use verified figures.";
    case "Comments flying in":
      return "Separate comments with / to bring them in one at a time.";
    case "Rewind":
      return "Play from an earlier section to capture frames for the reverse flashback. Audio continues forward.";
    case "New room":
      return "Add a room photo as the backdrop. A neutral background appears until you add one.";
    case "Magazine cover":
      return "Separate the masthead and cover lines with /.";
    case "Words behind my head":
      return "Use a short headline. Drag it over the hairline. A clear, front-facing shot works best.";
    default:
      return "Play the section to see the effect. Use short text or leave it blank for video only.";
  }
}
export function prepareScene() {
  return Promise.allSettled(
    ["Playfair Display 700", "Newsreader 500 italic"].map((f) =>
      prepareTypeface(f),
    ),
  );
}

type Surface = OffscreenCanvas | HTMLCanvasElement;
function surface(w: number, h: number): Surface {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
// Keep frame history local to one playback. Never retain full-size decoded video frames.
export class SceneFrames {
  history: { time: number; image: Surface }[] = [];
  private base?: Surface;
  private tracker?: ReturnType<typeof crownTracker>;
  private last?: number[];
  private lastTime = -1;
  private files: File[] = [];
  tiles: ImageBitmap[] = [];
  async load(files: File[]) {
    if (
      this.files.length === files.length &&
      files.every((f, i) => this.files[i] === f)
    )
      return false;
    this.close();
    const batch = (this.files = files.slice());
    const loaded = await Promise.all(
      files.map((f) =>
        createImageBitmap(f, { resizeWidth: 360 }).catch(() => undefined),
      ),
    );
    const tiles = loaded.filter((b): b is ImageBitmap => !!b);
    if (batch !== this.files) {
      tiles.forEach((b) => b.close());
      return false;
    }
    this.tiles = tiles;
    return true;
  }
  close() {
    this.files = [];
    this.tiles.forEach((b) => b.close());
    this.tiles = [];
  }
  record(source: Surface, time: number, overlay?: Surface, text?: Surface) {
    if (!source.width || !source.height) return;
    if ((this.history.at(-1)?.time ?? -1) > time + 0.04)
      this.history = this.history.filter((x) => x.time < time);
    if (time - (this.history.at(-1)?.time ?? -1) < 0.15) return;
    const image = surface(144, 256);
    image.getContext("2d")!.drawImage(source, 0, 0, 144, 256);
    for (const layer of [overlay, text])
      if (layer) image.getContext("2d")!.drawImage(layer, 0, 0, 144, 256);
    this.history.push({ time, image });
    if (this.history.length > 100) this.history.shift();
  }
  snapshot(source: Surface | HTMLVideoElement, focus: number) {
    const w = "videoWidth" in source ? source.videoWidth : source.width,
      h = "videoHeight" in source ? source.videoHeight : source.height;
    if (!w || !h || ("readyState" in source && source.readyState < 2)) return;
    const sw = Math.min(w, (h * 9) / 16),
      sh = (sw * 16) / 9;
    const width = Math.min(1080, Math.round(sw)),
      height = Math.round((width * 16) / 9);
    if (!this.base || this.base.width !== width)
      this.base = surface(width, height);
    const c = this.base.getContext("2d")!;
    c.clearRect(0, 0, width, height);
    c.drawImage(
      source,
      (w - sw) * focus,
      (h - sh) / 2,
      sw,
      sh,
      0,
      0,
      width,
      height,
    );
    return this.base;
  }
  // Extend the hairline down to the shoulders by following nearby contrast edges.
  portrait(src: Surface, time: number) {
    if (typeof OffscreenCanvas !== "undefined") this.tracker ??= crownTracker();
    const head = this.tracker?.(src, time);
    const path = new Path2D();
    const points = head?.points;
    const left = points?.[0]?.[0] ?? 0.345,
      right = points?.at(-1)?.[0] ?? 0.655;
    const cx = (left + right) / 2,
      top = head?.top ?? 0.29,
      chin = head?.chin ?? 0.54;
    const cy = points?.[0]?.[1] ?? 0.42;
    if (points)
      points.forEach(([x, y], i) =>
        i ? path.lineTo(x * 1080, y * 1920) : path.moveTo(x * 1080, y * 1920),
      );
    else {
      path.moveTo(left * 1080, cy * 1920);
      path.bezierCurveTo(367, 470, 713, 470, right * 1080, cy * 1920);
    }
    const small = surface(162, 288),
      ctx = small.getContext("2d")!;
    ctx.drawImage(src, 0, 0, 162, 288);
    const data = ctx.getImageData(0, 0, 162, 288).data;
    const edges: number[] = [];
    for (const side of [1, -1]) {
      const start = side === 1 ? right : left;
      let prev = start;
      for (let i = 1; i <= 72; i++) {
        const y = cy + ((1 - cy) * i) / 72;
        const shoulder = Math.min(1, Math.max(0, (y - chin + 0.02) / 0.11));
        const target =
          start + side * (shoulder * 0.18 + Math.max(0, y - chin) * 0.12);
        const guess = prev * 0.65 + target * 0.35;
        let best = -Infinity,
          x = guess;
        for (
          let j = Math.max(2, Math.round(guess * 162) - 9);
          j <= Math.min(159, Math.round(guess * 162) + 9);
          j++
        ) {
          const at = (Math.min(287, Math.floor(y * 288)) * 162 + j) * 4;
          let score = -3 * (j - guess * 162) ** 2;
          for (let k = 0; k < 3; k++)
            score += Math.abs(data[at + k - 8] - data[at + k + 8]);
          if (score > best) {
            best = score;
            x = j / 162;
          }
        }
        const old = this.last?.[edges.length];
        prev = 0.32 * prev + 0.68 * x;
        edges.push(
          old !== undefined &&
            time >= this.lastTime &&
            time - this.lastTime < 0.2 &&
            Math.abs(old - prev) < 0.05
            ? old * 0.4 + prev * 0.6
            : prev,
        );
      }
    }
    this.last = edges;
    this.lastTime = time;
    for (let i = 0; i < 144; i++)
      path.lineTo(
        edges[i] * 1080,
        (cy + ((1 - cy) * (i < 72 ? i + 1 : 144 - i)) / 72) * 1920,
      );
    path.closePath();
    return { path, cx: cx * 1080, top: top * 1920 };
  }
}
type Tile = Surface | ImageBitmap;
const clamp = (a: number) => Math.max(0, Math.min(a, 1));
const ease = (a: number) => 1 - (1 - clamp(a)) ** 3;
export function scene(
  c: Pen,
  pen: Pen,
  w: number,
  h: number,
  s: Section,
  name: Style,
  words: string,
  p: number,
  time: number,
  colors: readonly string[],
  frames: SceneFrames,
  src?: Surface,
  image?: ImageBitmap,
  face?: string,
) {
  c.save();
  c.scale(w / 1080, h / 1920);
  if (pen !== c) {
    pen.save();
    pen.scale(w / 1080, h / 1920);
  }
  const [ink, , accent] = colors;
  const entry = ease(p * 4),
    dx = (s.textOffset?.x ?? 0) * 1080,
    dy = (s.textOffset?.y ?? 0) * 1920;
  const lines = words
    .split("/")
    .map((v) => v.trim())
    .filter(Boolean);
  function label(
    str: string,
    x: number,
    y: number,
    size: number,
    max = 936,
    italic = false,
    color = ink,
    ctx = pen,
  ) {
    if (!str) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const font = (n: number) =>
      canvasTypeface(
        face ?? (italic ? "Newsreader 500 italic" : "Playfair Display 700"),
        n,
        (italic ? "italic " : "") + n + "px serif",
        italic ? 1 : 0,
      );
    ctx.font = font(size);
    ctx.font = font(
      Math.min(size, (size * max) / Math.max(1, ctx.measureText(str).width)),
    );
    ctx.fillStyle = color;
    ctx.shadowColor = "#0006";
    ctx.shadowBlur = w * 0.008;
    ctx.shadowOffsetY = w * 0.002;
    ctx.fillText(str, 0, 0, max);
    ctx.restore();
  }
  function tile(
    pic: Tile,
    x: number,
    y: number,
    width: number,
    height: number,
    r = 0,
  ) {
    if (!pic.width || !pic.height || width <= 0 || height <= 0) return;
    c.save();
    c.beginPath();
    c.roundRect(x, y, width, height, r);
    c.clip();
    const k = Math.max(width / pic.width, height / pic.height);
    c.drawImage(
      pic,
      x + (width - pic.width * k) / 2,
      y + (height - pic.height * k) / 2,
      pic.width * k,
      pic.height * k,
    );
    c.restore();
  }
  const history = frames.history;
  const pick = (i: number, n: number) =>
    frames.tiles.length
      ? frames.tiles[i % frames.tiles.length]
      : (history[Math.floor((i * history.length) / n)]?.image ?? src);
  const person =
    src && [0, 2, 3, 5, 7, 8, 12, 15, 16, 17].some((i) => styles[i] === name)
      ? frames.portrait(src, time)
      : undefined;
  function cut(x = 0, y = 0, k = 1) {
    if (!src || !person) return;
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    c.clip(person.path);
    c.drawImage(src, 0, 0, 1080, 1920);
    c.restore();
  }
  function backdrop() {
    const g = c.createLinearGradient(0, 0, 980, 1600);
    g.addColorStop(0, "#d2c6b6");
    g.addColorStop(1, "#716459");
    c.fillStyle = g;
    c.fillRect(0, 0, 1080, 1920);
    if (image) {
      const pos = s.photoOffsets?.[Math.floor(p * s.photos.length)];
      const scale = pos?.scale ?? 1;
      tile(
        image,
        1080 * ((pos?.x ?? 0) + (1 - scale) / 2),
        1920 * ((pos?.y ?? 0) + (1 - scale) / 2),
        1080 * scale,
        1920 * scale,
      );
    }
  }
  const y =
    s.position === "Bottom" ? 1340 : s.position === "Center" ? 870 : 300;
  const text = (
    str: string,
    x: number,
    at: number,
    size: number,
    max = 936,
    italic = false,
    color = ink,
  ) => label(str, x + dx, at + dy, size, max, italic, color);
  let caption = true;
  switch (name) {
    case "Twin reels":
    case "Reel carousel": {
      const pair = name === "Twin reels",
        count = pair ? 2 : 4;
      const exit = ease((1 - p) * 6);
      for (let i = 0; i < count; i++) {
        const pic = pick(i, count);
        if (!pic) continue;
        const up = ease((p - i * 0.042) * 5) * exit,
          side = i ? 1 : -1;
        const width = pair ? 365 : 286,
          height = width * 1.66;
        c.save();
        c.globalAlpha *= up;
        c.translate(
          pair
            ? 540 + side * (245 + 40 * up)
            : 540 + (i - 1.5) * 310 + 390 * (0.5 - p),
          (pair ? 600 : 695) + 150 * (1 - up),
        );
        c.rotate(pair ? side * 0.115 * up : 0);
        c.scale(0.94 + 0.06 * up, 0.94 + 0.06 * up);
        c.shadowColor = "#0005";
        c.shadowBlur = 26;
        c.shadowOffsetY = 12;
        c.fillStyle = "#fff";
        c.beginPath();
        c.roundRect(-width / 2, -height / 2, width, height, 24);
        c.fill();
        c.shadowColor = "transparent";
        tile(pic, -width / 2 + 3, -height / 2 + 24, width - 6, height - 27, 20);
        c.restore();
      }
      cut();
      break;
    }
    case "Type echo": {
      const k = entry * ease((1 - p) * 6);
      c.save();
      c.globalAlpha *= k;
      c.translate(540, 960 + 130 * (1 - k));
      c.rotate(-0.085 + 0.05 * p);
      c.fillStyle = "#121212";
      c.beginPath();
      c.roundRect(-405, -710, 810, 1420, 42);
      c.fill();
      const echo = words.split(/\s+/).at(-1);
      if (echo)
        for (let j = -3; j <= 3; j++)
          if (j) label(echo, 0, 188 * j, 160, 720, true, "#ffffff24", c);
      for (const [x, y] of [
        [-313, 210],
        [298, -310],
        [249, 406],
      ]) {
        c.save();
        c.translate(x, y);
        c.rotate(p);
        c.fillStyle = accent;
        c.beginPath();
        for (let a = 0; a < 8; a++) {
          const r = a % 2 ? 5 : 24;
          c.lineTo(
            Math.cos((a * Math.PI) / 4) * r,
            Math.sin((a * Math.PI) / 4) * r,
          );
        }
        c.fill();
        c.restore();
      }
      c.restore();
      break;
    }
    case "Words behind my head":
    case "Magazine cover": {
      caption = false;
      const mag = name === "Magazine cover";
      const at = Math.max(510, person?.top ?? 550) + (y - 300) * 0.7;
      const a = words.split(/\s+/),
        mid = Math.ceil(a.length / 2);
      const parts =
        lines.length > 1
          ? [lines[0], lines[1], lines.slice(2).join(" ")].filter(Boolean)
          : [a.slice(0, mid).join(" "), a.slice(mid).join(" ")];
      pen.save();
      if (person) {
        const mask = new Path2D();
        mask.rect(-1080, -1920, 3240, 5760);
        mask.addPath(person.path);
        pen.clip(mask, "evenodd");
      }
      pen.globalAlpha *= entry;
      if (mag) {
        text(
          (lines[0] ?? "").toUpperCase(),
          540,
          at - 60 + (1 - entry) * 75,
          340,
          1010,
        );
        text(lines[1] ?? "", 277, at - 268, 55, 440, true);
        text(lines.slice(2).join(" "), 850, at + 210, 62, 355, true);
      } else
        parts.forEach((line, i) => {
          if (!line) return;
          pen.save();
          const e = ease((p - i * 0.085) * 5);
          pen.globalAlpha *= e;
          text(
            i > 1 ? line : line.toUpperCase(),
            540,
            at + 60 - (parts.length - 1 - i) * 202 + (1 - e) * 92,
            i > 1 ? 140 : 210,
            980,
            i > 1,
          );
          pen.restore();
        });
      pen.restore();
      break;
    }
    case "Reels in a circle":
    case "Reels like dominoes":
    case "Recap wall": {
      const ring = name === "Reels in a circle",
        wall = name === "Recap wall",
        n = wall ? 15 : ring ? 8 : 6;
      for (let i = 0; i < n; i++) {
        const pic = pick(i, n);
        if (!pic) continue;
        const e = ease((p - i * 0.024) * 5),
          angle = (i * Math.PI) / 4 + p * 0.65;
        c.save();
        c.globalAlpha *= e;
        if (wall)
          tile(
            pic,
            (i % 5) * 216,
            Math.floor(i / 5) * 384 + (1 - e) * 125,
            216,
            384,
          );
        else if (ring) {
          c.translate(
            540 + 390 * Math.sin(angle) * e,
            812 - 550 * Math.cos(angle) * e,
          );
          c.scale(0.5 + e * 0.5, 0.5 + e * 0.5);
          tile(pic, -90, -160, 180, 320, 18);
        } else {
          c.translate(167 + i * 155, 560);
          c.rotate(-1.28 * ease((p - 0.1 - i * 0.1) * 4));
          tile(pic, -90, -314, 180, 320, 12);
        }
        c.restore();
      }
      if (wall) cut();
      break;
    }
    case "Five of me":
      for (const i of [-2, 2, -1, 1])
        cut(540 * 0.12 + 175 * i * entry, 1920 * 0.12, 0.88);
      cut();
      break;
    case "Rip the screen": {
      const b = ease(p * 1.45);
      c.save();
      c.beginPath();
      for (const side of [-1, 1])
        for (let i = 0; i <= 70; i++) {
          const j = side < 0 ? i : 70 - i;
          const x =
            540 +
            side *
              b *
              (630 + 45 * Math.sin(j * 1.72) + 24 * Math.sin(j * 7.8)) +
            75 * Math.sin(j * 0.09);
          if (!i && side < 0) c.moveTo(x, 0);
          else c.lineTo(x, j * 28);
        }
      c.closePath();
      c.lineWidth = 28;
      c.strokeStyle = "#fffaf1";
      c.stroke();
      c.clip();
      backdrop();
      cut();
      c.restore();
      break;
    }
    case "Views going up": {
      caption = false;
      const match = words
        .replace(/,/g, "")
        .match(/(\d+(?:\.\d+)?)\s*([km])?\b/i);
      const target = match
        ? Number(match[1]) *
          (match[2]?.toLowerCase() === "m" ? 1e6 : match[2] ? 1000 : 1)
        : 0;
      if (target) {
        text(
          Math.round(target * clamp(p * 1.24) ** 2).toLocaleString("en-US"),
          540,
          y,
          211,
        );
        text(
          words.replace(/[\d,.]+\s*[km]?\b/i, "").trim() || "views",
          540,
          y + 165,
          98,
          850,
          true,
          accent,
        );
      } else text(words, 540, y, 140);
      break;
    }
    case "Out of my phone": {
      if (!src) break;
      backdrop();
      const k = 0.76,
        x = 540 * (1 - k),
        origin = 238,
        t = Math.min(
          835,
          origin + (person?.top ?? 550) * k + 145 * entry - 72 * (1 - entry),
        ),
        height = origin + 1920 * k - t;
      c.save();
      c.beginPath();
      c.roundRect(x, t, 1080 * k, height, 74);
      c.fillStyle = "#161513";
      c.fill();
      c.clip();
      c.drawImage(src, x, origin, 1080 * k, 1920 * k);
      c.restore();
      c.beginPath();
      c.roundRect(x, t, 1080 * k, height, 74);
      c.strokeStyle = "#161513";
      c.lineWidth = 15;
      c.stroke();
      c.save();
      c.beginPath();
      c.rect(0, 0, 1080, t + 14);
      c.clip();
      c.translate(x, origin);
      c.scale(k, k);
      cut();
      c.restore();
      break;
    }
    case "Throw a word": {
      caption = false;
      pen.save();
      pen.translate(
        dx + 540 + 1580 * (p - 0.5),
        dy + y + 1400 * (p - 0.5) ** 2,
      );
      pen.rotate((p - 0.5) * 1.45);
      label(words, 0, 0, 226);
      pen.restore();
      break;
    }
    case "New room":
      if (src) {
        backdrop();
        cut();
      }
      break;
    case "Money coming in":
    case "Comments flying in": {
      caption = false;
      const money = name === "Money coming in";
      lines.slice(0, 5).forEach((line, i) => {
        const e = ease((p - i * 0.115) * 4);
        if (!e) return;
        pen.save();
        pen.globalAlpha *= e;
        const width = money ? 800 : Math.min(660, 200 + line.length * 21);
        pen.translate(
          540 +
            dx +
            (money ? 0 : (i % 2 ? 1 : -1) * (495 - width / 2 + 620 * (1 - e))),
          dy + y - 95 + i * (money ? 195 : 172) - (money ? 180 * (1 - e) : 0),
        );
        pen.fillStyle = "#fffefb";
        pen.shadowColor = "#130e083f";
        pen.shadowBlur = w * 0.018;
        pen.beginPath();
        pen.roundRect(-width / 2, -70, width, 140, 31);
        pen.fill();
        pen.shadowBlur = 0;
        pen.fillStyle = "#201e23";
        pen.textAlign = money ? "left" : "center";
        pen.textBaseline = "middle";
        if (money) {
          pen.font = "34px sans-serif";
          pen.fillText("Payment received", -345, -27);
          pen.font = "bold 58px sans-serif";
          pen.fillText(line, -345, 28, 680);
        } else {
          pen.font = "500 40px sans-serif";
          pen.fillText(line, 0, 0, width - 58);
        }
        pen.restore();
      });
      break;
    }

    case "Break the glass": {
      if (!src) break;
      const point = (i: number, j: number) => {
        const angle = ((i % 16) * Math.PI) / 8 + 0.07 * Math.sin((i % 16) * 23);
        const r =
          [0, 194, 416, 747, 2140][j] * (1 + 0.15 * Math.cos((i % 16) * 7 + j));
        return [432 + r * Math.cos(angle), 735 + r * Math.sin(angle)] as const;
      };
      for (let i = 0; i < 16; i++)
        for (let j = 0; j < 4; j++) {
          const fall = clamp(
            (p - 0.19 - j * 0.043 - 0.04 * Math.sin(i)) * 1.62,
          );
          const [x, y] = point(i, j);
          c.save();
          c.translate(x + fall * (x - 430) * 0.29, y + fall ** 2 * 2200);
          c.rotate(fall * Math.sin(i * 12 + j) * 1.15);
          c.translate(-x, -y);
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(...point(i + 1, j));
          c.lineTo(...point(i + 1, j + 1));
          c.lineTo(...point(i, j + 1));
          c.closePath();
          c.clip();
          c.drawImage(src, fall * 55 * Math.sin(i), fall * 28, 1080, 1920);
          c.lineWidth = 6;
          c.strokeStyle = "#ffffffbf";
          c.globalAlpha *= ease((p - j * 0.034) * 16);
          c.stroke();
          c.restore();
        }
      break;
    }
    case "Tiny me": {
      const k = 0.24 * entry;
      cut(
        340 - (person?.cx ?? 540) * k,
        1180 - 1920 * k - 85 * Math.sin(p * Math.PI),
        k,
      );
      break;
    }
    case "Rewind": {
      if (src && p < 0.32) frames.record(src, time);
      const q = clamp((p - 0.32) * 1.6);
      if (q > 0) {
        const pic =
          history[Math.floor((1 - q) * (history.length - 1))]?.image ?? src;
        if (pic) tile(pic, 0, 0, 1080, 1920);
        for (const x of [433, 545]) {
          c.beginPath();
          c.moveTo(x, 970);
          c.lineTo(x + 106, 899);
          c.lineTo(x + 106, 1041);
          c.closePath();
          c.fillStyle = ink;
          c.fill();
        }
      }
      break;
    }
  }
  if (caption && words) {
    pen.save();
    pen.globalAlpha *= entry;
    text(words, 540, y + 50 * (1 - entry), 119);
    pen.restore();
  }
  if (pen !== c) pen.restore();
  c.restore();
}
