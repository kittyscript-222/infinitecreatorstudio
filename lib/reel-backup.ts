import { artSchema, sectionSchema } from "./reel-art";
import { effects } from "./reel-effects";
import { z } from "zod";
import { editable, beats, type Draft } from "./ai/model";
import { validTimeline, type ReelProject } from "./reel-project";
import { cutDuration } from "./reel-timeline";
import { scan, type Source } from "./rough-cut";

// One bounded UTF-8 manifest followed by uncompressed media in source order.
// File slices avoid base64 and keep the video bytes out of JavaScript memory.
const magic = "ICSREEL1";
const maxHeader = 1024 * 1024;
const percent = z.number().min(0).max(100);
const grade = z.enum(["natural", "cinematic", "bright", "auto"]);
const fileInfo = z.object({
  name: z.string().min(1).max(512),
  size: z.number().int().positive(),
  type: z.string().max(120),
  lastModified: z.number().int(),
});
const manifest = z
  .object({
    quick: z.boolean(),
    art: artSchema
      .extend({
        hookPhotos: z
          .array(
            fileInfo
              .extend({
                type: z.string().regex(/^image\/(jpeg|png|webp)$/),
                size: z.number().int().positive().max(16000000),
              })
              .nullable(),
          )
          .max(5)
          .optional(),
        sections: z
          .array(
            sectionSchema.extend({
              photos: z
                .array(
                  fileInfo.extend({
                    type: z.enum(["image/jpeg", "image/png", "image/webp"]),
                    size: z.number().int().positive().max(16000000),
                  }),
                )
                .max(5),
            }),
          )
          .max(20),
      })
      .optional(),
    saved: z.number().int().nonnegative().max(8640000000000000),
    draft: editable,
    sources: z
      .array(fileInfo.extend({ type: z.string().regex(/^video\/[\w.+-]+$/i) }))
      .min(1)
      .max(10),
    music: fileInfo
      .extend({ type: z.string().regex(/^(?:audio\/[\w.+-]+)?$/i) })
      .optional(),
    shots: z
      .array(
        z.object({
          source: z.number().int().nonnegative(),
          beat: z.number().int().nonnegative(),
          start: z.number().nonnegative(),
          length: z.number().finite().positive(),
          direction: z
            .object({
              subject: percent,
              look: grade,
              transition: z.enum(["cut", "fade"]),
            })
            .optional(),
        }),
      )
      .min(1)
      .max(256),
    words: z
      .array(
        z.object({
          word: z.string().max(100),
          start: z.number().nonnegative(),
          end: z.number().positive(),
          decision: z.enum(["cut", "keep"]).optional(),
        }),
      )
      .max(1000),
    settings: z.object({
      format: z.enum(["portrait", "landscape", "square", "feed"]).optional(),
      fit: z.boolean().optional(),
      editorial: z.boolean().optional(),
      roomReduction: z.boolean().optional(),
      accents: z.boolean().optional(),
      effect: z.enum(effects).optional(),
      effectVolume: z.number().min(0).max(100).optional(),
      voiceBalance: z.boolean().optional(),
      preservePauses: z.boolean().optional(),
      silence: z.boolean(),
      fillers: z.boolean(),
      captionZone: z.enum(["lower", "upper", "middle"]).optional(),
      highlight: z.boolean(),
      track: z.boolean(),
      faces: z.boolean().optional(),
      grade,
      transition: z.enum(["cut", "fade", "auto"]),
      broll: z.boolean(),
      musicSync: z.boolean(),
      volume: percent,
      speed: z.number().min(0.8).max(1.5),
      limit: z.number().finite().min(1),
    }),
    focus: percent,
    punch: z.boolean(),
    mp4: z.boolean(),
  })
  .refine(({ draft, words, shots }) => {
    const duration = cutDuration(shots);
    return (
      draft.lines.length === 5 &&
      !draft.cuts?.some(
        (stop, i) =>
          stop <= (draft.cuts?.[i - 1] ?? 0) || stop >= draft.duration,
      ) &&
      words.every(
        (w, i) =>
          w.start < w.end &&
          w.end <= duration + 0.001 &&
          w.start >= (words[i - 1]?.end ?? 0) - 0.001,
      )
    );
  });

function describe({ name, size, type, lastModified }: File) {
  return { name, size, type, lastModified };
}
export function packReel(project: ReelProject, quick: boolean) {
  const { saved, draft, shots, focus, punch, mp4, finish } = project;
  const files = project.sources.map((s) => {
    if (!s.file) throw Error("Missing clip");
    return s.file;
  });
  const metadata = manifest.parse({
    quick,
    saved,
    draft,
    shots,
    focus,
    punch,
    mp4,
    settings: finish.settings,
    art: finish.art && {
      ...finish.art,
      hookPhotos: finish.art.hookPhotos?.map((file) =>
        file ? describe(file) : null,
      ),
      sections: finish.art.sections.map((s) => ({
        ...s,
        photos: s.photos.map(describe),
      })),
    },
    words: finish.words,
    sources: files.map(describe),
    music: finish.music && describe(finish.music),
  });
  const json = new TextEncoder().encode(JSON.stringify(metadata));
  if (json.length > maxHeader) throw Error("Project too large");
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, json.length);
  if (finish.music) files.push(finish.music);
  for (const file of finish.art?.hookPhotos ?? []) if (file) files.push(file);
  for (const section of finish.art?.sections ?? [])
    files.push(...section.photos);
  return new Blob([magic, length.buffer, json, ...files], {
    type: "application/octet-stream",
  });
}

export async function unpackReel(blob: Blob, quick: boolean) {
  if ((await blob.slice(0, 8).text()) !== magic) throw Error("Invalid backup");
  const length = new DataView(await blob.slice(8, 12).arrayBuffer()).getUint32(
    0,
  );
  if (!length || length > maxHeader) throw Error("Invalid header");
  let pos = 12 + length;
  const meta = manifest.parse(JSON.parse(await blob.slice(12, pos).text()));
  if (meta.quick !== quick) throw Error("Wrong editor");
  function read(info: z.infer<typeof fileInfo>) {
    const end = pos + info.size;
    if (end > blob.size) throw Error("Incomplete backup");
    const file = new File([blob.slice(pos, end)], info.name, {
      type: info.type,
      lastModified: info.lastModified,
    });
    pos = end;
    return file;
  }
  const clips = meta.sources.map(read);
  const music = meta.music && read(meta.music);
  const art = meta.art && {
    ...meta.art,
    hookPhotos: meta.art.hookPhotos?.map((file) => (file ? read(file) : null)),
    sections: meta.art.sections.map((s) => ({
      ...s,
      photos: s.photos.map(read),
    })),
  };
  if (pos !== blob.size) throw Error("Unexpected trailing data");
  return { meta, clips, music, art };
}

export async function openBackup(
  blob: Blob,
  current: Draft,
  quick: boolean,
  signal: AbortSignal,
) {
  const { meta, clips, music, art } = await unpackReel(blob, quick);
  const draft = { ...current, ...meta.draft, cuts: meta.draft.cuts };
  const sources: Source[] = [];
  for (const file of clips) {
    signal.throwIfAborted();
    const url = URL.createObjectURL(file);
    try {
      sources.push({ ...(await scan(url, file.name, signal)), file });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  signal.throwIfAborted();
  if (
    !validTimeline(
      meta.shots,
      sources.map((s) => s.duration),
      beats(draft),
      quick,
    )
  )
    throw Error("Invalid timeline");
  const data: ReelProject = {
    version: 1,
    saved: meta.saved,
    draft: meta.draft,
    shots: meta.shots,
    sources,
    mp4: meta.mp4,
    focus: meta.focus,
    punch: meta.punch,
    finish: {
      ...(art ? { art } : {}),
      settings: meta.settings,
      words: meta.words,
      music,
    },
  };
  return { data, draft };
}
