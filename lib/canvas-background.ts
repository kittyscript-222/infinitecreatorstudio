// Fixed geometry keeps the RGB request below the Vercel 4.5 MB request limit.
// The server never infers dimensions, channels or a file format from the input.
export const width = 1080;
export const height = 1350;
export const rgbSize = width * height * 3;

export function drawCrop(
  canvas: HTMLCanvasElement,
  source: ImageBitmap,
  zoom: number,
  x: number,
  y: number,
) {
  const ctx = canvas.getContext("2d", {
    alpha: false,
    willReadFrequently: true,
  });
  if (!ctx) throw Error("Canvas unavailable");
  const scale =
    (Math.max(width / source.width, height / source.height) * zoom) / 100;
  const w = source.width * scale,
    h = source.height * scale;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(
    source,
    ((width - w) * x) / 100,
    ((height - h) * y) / 100,
    w,
    h,
  );
}

export function flatten(canvas: HTMLCanvasElement) {
  const rgba = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
  const bytes = new Uint8Array(rgbSize);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    bytes[j++] = rgba[i];
    bytes[j++] = rgba[i + 1];
    bytes[j++] = rgba[i + 2];
  }
  return bytes;
}
