import { compositionAt } from "./carousel-templates";
import { drawArt, loadArtFonts } from "./carousel-art";
import { layoutAt } from "./draft-edits";
import { beats, type Draft } from "./ai/model";
export function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
type Deck = Pick<Draft, "style" | "lines" | "mode" | "caption">;
export async function prepareDeck(d: Deck) {
  if (d.lines.some((_, i) => compositionAt(d, i) !== "Classic"))
    await loadArtFonts();
  await document.fonts.ready;
}
export async function picture(d: Deck) {
  await prepareDeck(d);
  if (!d.style.photo) return;
  const img = new Image();
  img.src = "/api/images/" + d.style.photo;
  await img.decode();
  return img;
}
export function draw(
  canvas: HTMLCanvasElement,
  d: Deck,
  i: number,
  img?: HTMLImageElement,
  story = false,
) {
  canvas.width = 1080;
  canvas.height = story ? 1920 : 1350;
  const c = canvas.getContext("2d")!,
    { fonts, palette } = d.style,
    {
      alignment,
      size,
      position,
      shade,
      focusX = 50,
      focusY = 50,
    } = layoutAt(d, i);
  c.fillStyle = palette[0];
  c.fillRect(0, 0, 1080, canvas.height);
  const kind = compositionAt(d, i);
  // Keep a paper break between photo-heavy layouts in the mixed collection.
  if (
    d.style.template === "Studio mix" &&
    !d.style.layouts?.[i]?.template &&
    kind === "Highlight"
  )
    img = undefined;
  if (img && kind !== "Photo strip" && kind !== "Notebook") {
    const s = Math.max(1080 / img.width, canvas.height / img.height);
    c.drawImage(
      img,
      ((1080 - img.width * s) * focusX) / 100,
      ((canvas.height - img.height * s) * focusY) / 100,
      img.width * s,
      img.height * s,
    );
    if (kind === "Classic")
      c.fillStyle = "rgba(0,0,0," + (shade === 67 ? 2 / 3 : shade / 100) + ")";
    else {
      const gradient = c.createLinearGradient(0, 0, 0, canvas.height);
      const opacity = shade / 100;
      gradient.addColorStop(0, "rgba(0,0,0," + opacity * 0.76 + ")");
      gradient.addColorStop(
        0.31,
        "rgba(0,0,0," + opacity * (position === "middle" ? 0.24 : 0.75) + ")",
      );
      gradient.addColorStop(0.78, "rgba(0,0,0," + opacity + ")");
      gradient.addColorStop(1, "rgba(0,0,0," + opacity * 0.8 + ")");
      c.fillStyle = gradient;
    }
    c.fillRect(0, 0, 1080, canvas.height);
  }
  if (story) c.translate(0, 285);
  if (kind !== "Classic") return drawArt(c, d, i, kind, img);
  const ink = img ? "white" : palette[1],
    accent = img ? "white" : palette[2];
  c.fillStyle = ink;
  c.globalAlpha = 0.3;
  c.fillRect(88, 92, 904, 2);
  c.globalAlpha = 1;
  c.font = "24px monospace";
  c.fillText(d.mode.toUpperCase().split("").join(" "), 88, 143);
  c.textAlign = "right";
  c.fillText(
    String(i + 1).padStart(2, "0") + "  /  " + d.lines.length,
    992,
    143,
  );
  c.textAlign = alignment;
  const x = alignment === "left" ? 88 : 540;
  let rows: string[] = [],
    n = size;
  for (; n >= 20; n -= 2) {
    c.font =
      n +
      "px " +
      (fonts === "Sans"
        ? '"Inter Variable",sans-serif'
        : fonts === "Mono"
          ? "monospace"
          : "serif");
    rows = [""];
    for (const word of d.lines[i].trim().split(/\s+/)) {
      const last = rows.length - 1,
        line = (rows[last] + " " + word).trim();
      if (c.measureText(line).width <= 900) rows[last] = line;
      else {
        if (rows[last]) rows.push("");
        for (const ch of word) {
          if (c.measureText(rows.at(-1) + ch).width > 900) rows.push("");
          rows[rows.length - 1] += ch;
        }
      }
    }
    if (rows.length * n * 1.16 < 875) break;
  }
  const height = rows.length * n * 1.16;
  const y =
    position === "top"
      ? 230
      : position === "bottom"
        ? 1180 - height
        : 700 - height / 2;
  c.fillStyle = accent;
  c.fillRect(x - (x === 540 ? 35 : 0), y - 42, 70, 5);
  c.fillStyle = ink;
  rows.forEach((row, j) => c.fillText(row, x, y + n * (0.9 + j * 1.16)));
  c.fillStyle = accent;
  c.fillRect(88, 1252, (904 * (i + 1)) / d.lines.length, 5);
  return { font: n, rows: rows.length };
}
export async function exportSlides(
  d: Deck,
  background?: HTMLImageElement,
  story = false,
  onFrame?: (number: number, total: number) => void,
) {
  const { zipSync } = await import("fflate"),
    files: Record<string, Uint8Array> = {
      "caption.txt": new TextEncoder().encode(d.caption),
    };
  if (background) await prepareDeck(d);
  const img = background ?? (await picture(d)),
    canvas = document.createElement("canvas");
  for (let i = 0; i < d.lines.length; i++) {
    onFrame?.(i + 1, d.lines.length);
    draw(canvas, d, i, img, story);
    const file = await new Promise<Blob>((ok, fail) =>
      canvas.toBlob((b) => (b ? ok(b) : fail())),
    );
    files["slide-" + String(i + 1).padStart(2, "0") + ".png"] = new Uint8Array(
      await file.arrayBuffer(),
    );
  }
  download(
    new Blob([new Uint8Array(zipSync(files, { level: 0 }))]),
    story ? "stories.zip" : "carousel.zip",
  );
}
export function subtitles(d: Draft) {
  const stamp = (v: number) =>
    "00:" +
    String(Math.floor(v / 60)).padStart(2, "0") +
    ":" +
    String(v % 60).padStart(2, "0") +
    ",000";
  return (
    beats(d)
      .map(({ text, start, end }, i) =>
        [
          i + 1,
          stamp(start) + " --> " + stamp(end),
          text.replace(/\s+/g, " "),
        ].join("\n"),
      )
      .join("\n\n") + "\n"
  );
}
