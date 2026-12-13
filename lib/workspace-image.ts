import sharp from "sharp";
import { createHash } from "node:crypto";
import { z } from "zod";
import { height, width, rgbSize } from "./canvas-background";
import { readLimited } from "./body";

const field = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value));
const fields = z.object({
  key: z.uuidv4(),
  label: field(120),
  folder: field(48),
});
export function canvasFields(headers: Headers) {
  try {
    const parsed = fields.safeParse({
      key: headers.get("x-request-id"),
      label: decodeURIComponent(headers.get("x-label") ?? ""),
      folder: decodeURIComponent(headers.get("x-folder") ?? ""),
    });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// Saving the same crop twice after an interrupted response is idempotent.
// A different workspace or a different crop cannot reuse the same identifier.
export async function renderBackground(
  request: Request,
  workspace: string,
  values: z.infer<typeof fields>,
) {
  const rgb = await readLimited(request, rgbSize);
  if (!rgb || rgb.length !== rgbSize) return null;
  const digest = createHash("sha256")
    .update(
      JSON.stringify([workspace, values.key, values.label, values.folder]),
    )
    .update(rgb)
    .digest();
  digest[6] = (digest[6] & 15) | 0x40;
  digest[8] = (digest[8] & 63) | 0x80;
  const id = digest
    .subarray(0, 16)
    .toString("hex")
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  // Only the new, lossy WebP is persisted. No image or metadata parser runs
  // on the incoming bytes, even when they happen to start with a file header.
  const pixels = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .webp({ quality: 83, effort: 3 })
    .toBuffer();
  if (pixels.length > 1500000) return null;
  return { id, pixels };
}
