import { z } from "zod";

// Only reusable presentation and pacing choices belong in a saved style.
// Never carry over media, transcripts, duration limits or deleted words.
export const reelStyle = z.object({
  preservePauses: z.boolean().optional(),
  editorial: z.boolean().default(false),
  roomReduction: z.boolean().optional(),
  accents: z.boolean().optional(),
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
    reelStyle.pick({
      editorial: true,
      highlight: true,
      grade: true,
      silence: true,
      speed: true,
      roomReduction: true,
      voiceBalance: true,
      transition: true,
    }),
  )
  .max(8);
type History = z.infer<typeof styleHistory>;
export function learnedEdits(history: History) {
  const change: Partial<History[number]> = {};
  const labels: string[] = [];
  function preference<K extends keyof History[number]>(
    name: K,
    label: (value: NonNullable<History[number][K]>) => string,
  ) {
    if (history.length < 3) return;
    const last = history.at(-1)?.[name];
    if (
      last == null ||
      history.filter((row) => row[name] === last).length <
        Math.ceil(0.75 * history.length)
    )
      return;
    change[name] = last;
    labels.push(label(last));
  }
  preference("grade", (v) => v + " color");
  preference("speed", (v) => v + "×");
  preference("silence", (v) => (v ? "trim pauses" : "keep pauses"));
  preference("highlight", (v) => (v ? "highlight words" : "plain captions"));
  preference("editorial", (v) => (v ? "natural edit" : "standard edit"));
  preference("voiceBalance", (v) => (v ? "level voice" : "original volume"));
  preference("roomReduction", (v) =>
    v ? "reduce room noise" : "keep room tone",
  );
  preference("transition", (v) => v + " transitions");
  return { change, labels };
}
