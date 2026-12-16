import { z } from "zod";

// Only reusable presentation and pacing choices belong in a saved style.
// Never carry over media, transcripts, duration limits or deleted words.
export const reelStyle = z.object({
  preservePauses: z.boolean().optional(),
  editorial: z.boolean().default(false),
  roomReduction: z.boolean().optional(),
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
