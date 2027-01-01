import { createCanvas, loadImage, GlobalFonts } from "@napi-rs/canvas";
import { selection, files, faceStyle } from "./typefaces";
import { join } from "node:path";
import { draw } from "./render";
import type { Draft } from "./ai/model";
let loaded = false;
const registered = new Set<string>();
export async function slide(d: Draft, i: number, pixels?: Buffer) {
  for (const face of selection(d.style.fonts)) {
    if (registered.has(face)) continue;
    const key = GlobalFonts.registerFromPath(
      join(process.cwd(), "public", "typefaces", files[face]),
      faceStyle(face)!.fontFamily,
    );
    if (!key) throw Error("Could not register " + face);
    registered.add(face);
  }
  if (!loaded) {
    GlobalFonts.registerFromPath(
      join(
        process.cwd(),
        "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
      ),
      "Inter Variable",
    );
    for (const [file, family] of [
      [
        "@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2",
        "Instrument Serif",
      ],
      [
        "@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2",
        "Instrument Italic",
      ],
      [
        "@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2",
        "Caveat",
      ],
    ])
      GlobalFonts.registerFromPath(
        join(process.cwd(), "node_modules", file),
        family,
      );
    loaded = true;
  }
  if (!d.lines[i] || d.kind !== "carousel" || (d.style.photo && !pixels))
    throw Error("Missing slide");
  const canvas = createCanvas(1080, 1350);
  const image = pixels ? await loadImage(pixels) : undefined;
  draw(
    canvas as unknown as HTMLCanvasElement,
    d,
    i,
    image as unknown as HTMLImageElement,
  );
  return canvas.encode("jpeg", 92);
}
