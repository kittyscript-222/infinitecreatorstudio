import { effects } from "./reel-effects";
import { z } from "zod";

// Only reusable presentation and pacing choices belong in a saved style.
// Never carry over media, transcripts, duration limits or deleted words.
export const reelStyle = z.object({
  captionZone: z.enum(["lower", "upper", "middle"]).optional(),
  preservePauses: z.boolean().optional(),
  editorial: z.boolean().default(false),
  roomReduction: z.boolean().optional(),
  accents: z.boolean().optional(),
  effect: z.enum(effects).optional(),
  effectVolume: z.number().min(0).max(100).optional(),
  voiceBalance: z.boolean().default(false),
  format: z
    .enum(["portrait", "square", "feed", "landscape"])
    .default("portrait"),
  fit: z.boolean().default(false),
  track: z.boolean(),
  faces: z.boolean().optional(),
  highlight: z.boolean(),
  silence: z.boolean(),
  grade: z.enum(["auto", "natural", "cinematic", "bright"]),
  transition: z.enum(["auto", "fade", "cut"]),
  volume: z.number().min(0).max(100),
  musicSync: z.boolean(),
  speed: z.number().min(0.8).max(1.5),
});

// Only store presentation choices. A reel never contributes filenames,
// client copy, transcripts, or audio to this device preference.
export const styleHistory = z
  .array(
    reelStyle
      .pick({
        editorial: true,
        highlight: true,
        captionZone: true,
        grade: true,
        silence: true,
        speed: true,
        roomReduction: true,
        accents: true,
        effect: true,
        effectVolume: true,
        preservePauses: true,
        faces: true,
        track: true,
        voiceBalance: true,
        transition: true,
      })
      .partial({ track: true })
      .extend({
        sample: z
          .string()
          .regex(/^[a-f0-9]{32}$/)
          .optional(),
      }),
  )
  .max(8);
type History = z.infer<typeof styleHistory>;
// Hash three small slices on device, so a renamed or re-exported source set
// counts once. Never persist the slices or send this identifier to a provider.
export async function exportSample(scope: string, files: Blob[]) {
  const digest = async (data: Blob) => {
    const hash = await crypto.subtle.digest(
      "SHA-256",
      await data.arrayBuffer(),
    );
    return Array.from(new Uint8Array(hash, 0, 16), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  };
  const parts = await Promise.all(
    files.map((file) => {
      const offset = Math.max(0, Math.floor((file.size - 4096) / 2));
      return digest(
        new Blob([
          String(file.size),
          ":",
          file.slice(0, 4096),
          file.slice(offset, offset + 4096),
          file.slice(-4096),
        ]),
      );
    }),
  );
  return digest(
    new Blob([JSON.stringify([scope, [...new Set(parts)].sort()])]),
  );
}
export function recordStyle(rows: History, settings: unknown, sample: string) {
  return styleHistory.parse([
    ...rows.filter((r) => r.sample !== sample).slice(-7),
    { ...reelStyle.parse(settings), sample },
  ]);
}
export const groups = {
  Color: ["grade"],
  Captions: ["captionZone", "highlight"],
  Framing: ["track", "faces"],
  Pacing: ["speed", "silence", "preservePauses", "editorial", "transition"],
  Sound: ["voiceBalance", "roomReduction", "accents", "effect", "effectVolume"],
} as const;
export const ignoredGroups = z
  .array(z.enum(["Color", "Captions", "Framing", "Pacing", "Sound"]))
  .max(5);
type Group = z.infer<typeof ignoredGroups>[number];
type StyleKey = Exclude<keyof History[number], "sample">;
export function learnedEdits(history: History, ignored: Group[] = []) {
  const skipped = new Set<StyleKey>(ignored.flatMap((g) => [...groups[g]]));
  const change: Partial<Pick<History[number], StyleKey>> = {};
  const evidence: { label: string; count: number }[] = [];
  const labels: string[] = [];
  function preference<K extends StyleKey>(
    name: K,
    label: (value: NonNullable<History[number][K]>) => string,
  ) {
    if (history.length < 3 || skipped.has(name)) return;
    const last = history.at(-1)?.[name];
    if (
      last == null ||
      history.filter((row) => row[name] === last).length <
        Math.ceil(0.75 * history.length)
    )
      return;
    change[name] = last;
    labels.push(label(last));
    evidence.push({
      label: label(last),
      count: history.filter((row) => row[name] === last).length,
    });
  }
  preference("grade", (v) => v + " color");
  preference("speed", (v) => v + "×");
  preference("silence", (v) => (v ? "trim pauses" : "keep pauses"));
  preference("captionZone", (v) => v + " captions");
  preference("highlight", (v) => (v ? "highlight words" : "plain captions"));
  preference("editorial", (v) => (v ? "natural edit" : "standard edit"));
  preference("voiceBalance", (v) => (v ? "level voice" : "original volume"));
  preference("roomReduction", (v) =>
    v ? "reduce room noise" : "keep room tone",
  );
  preference("transition", (v) => v + " transitions");
  preference("accents", (v) => (v ? "sound effects" : "no sound effects"));
  if (change.accents) {
    preference("effect", (v) => v);
    if (change.effect) preference("effectVolume", (v) => v + "% effects");
  }
  preference("track", (v) => (v ? "follow movement" : "fixed framing"));
  if (change.track)
    preference("faces", (v) => (v ? "prioritize faces" : "follow detail"));
  if (change.silence !== undefined)
    preference("preservePauses", (v) =>
      v ? "preserve natural pauses" : "tight pauses",
    );
  return { change, labels, evidence };
}

// Personal reference presets contain only a user-chosen label and these controls.
export const referencePresets = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(40),
      settings: reelStyle
        .pick({
          grade: true,
          speed: true,
          transition: true,
          silence: true,
          preservePauses: true,
          highlight: true,
          captionZone: true,
        })
        .partial()
        .extend({
          voiceBalance: z.boolean().optional(),
          editorial: z.boolean().optional(),
        }),
    }),
  )
  .max(8);
