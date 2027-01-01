import { z } from "zod";
import { styleSchema } from "./ai/model";

const project = z
  .object({
    version: z.literal(1),
    mode: z.enum(["Teach", "Story", "List"]),
    lines: z.array(z.string().max(240)).min(2).max(10),
    caption: z.string().max(1600),
    style: styleSchema.omit({ photo: true }).strict(),
  })
  .strict();
export type Deck = z.infer<typeof project>;
const backup = z
  .object({
    project,
    coverPhotos: z
      .string()
      .max(950000)
      .regex(/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/)
      .optional(),
    background: z
      .string()
      .max(4000000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/)
      .optional(),
  })
  .strict();

export const example: Deck = {
  version: 1,
  mode: "Story",
  lines: [
    "I filmed the same video fourteen times.",
    "Each take sounded a little more like a speech.",
    "So I put down the script and called a friend.",
    "She asked me what I was trying to say.",
    "My answer took twelve seconds. That was the whole video.",
    "Try recording your next idea as a voice note first.",
  ],
  caption: "Save this for the next time you get stuck on take one.",
  style: {
    fonts: "Sans",
    alignment: "left",
    size: 92,
    palette: ["#fafbfd", "#202532", "#3459df"],
  },
};

async function image(src: string) {
  const photo = new Image();
  photo.src = src;
  await photo.decode();
  return photo;
}

// Re-encode the visible crop only. The file's metadata and areas outside the
// 4:5 frame are excluded from both the editable copy and the exported images.
export async function cropPhoto(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10000000
  )
    throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 50000000) throw Error();
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const scale = Math.max(1080 / bitmap.width, 1350 / bitmap.height);
    const w = bitmap.width * scale,
      h = bitmap.height * scale;
    canvas
      .getContext("2d")!
      .drawImage(bitmap, (1080 - w) / 2, (1350 - h) / 2, w, h);
    return await image(canvas.toDataURL("image/jpeg", 0.9));
  } finally {
    bitmap.close();
  }
}

export function encodeDeck(
  deck: Deck,
  photo?: HTMLImageElement,
  coverPhotos?: HTMLImageElement,
) {
  const json = JSON.stringify(
    backup.parse({
      project: deck,
      background: photo?.src,
      coverPhotos: coverPhotos?.src,
    }),
  );
  if (new Blob([json]).size > 5100000) throw Error("Project too large");
  return json;
}

export function deckFile(...args: Parameters<typeof encodeDeck>) {
  return new Blob([encodeDeck(...args)], { type: "application/json" });
}

export async function openDeck(file: Blob) {
  if (file.size > 5100000) throw Error();
  const { project, background, coverPhotos } = backup.parse(
    JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      ),
    ),
  );
  const photo = background ? await image(background) : undefined;
  if (photo && (photo.naturalWidth !== 1080 || photo.naturalHeight !== 1350))
    throw Error();
  const scenes = coverPhotos ? await image(coverPhotos) : undefined;
  if (scenes && (scenes.naturalWidth !== 1122 || scenes.naturalHeight !== 1402))
    throw Error("Invalid scene sheet");
  return { deck: project, photo, scenes };
}
