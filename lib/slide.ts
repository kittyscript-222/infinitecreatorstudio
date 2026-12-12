import { createCanvas, loadImage, GlobalFonts } from "@napi-rs/canvas";
import { join } from "node:path";
import { draw } from "./render";
import type { Draft } from "./ai/model";
let loaded = false;
export async function slide(d: Draft, i: number, pixels?: Buffer) {
  if (!loaded) {
    GlobalFonts.registerFromPath(
      join(
        process.cwd(),
        "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
      ),
      "Inter Variable",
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
