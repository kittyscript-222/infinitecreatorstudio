import { z } from "zod";
import { platform } from "./ai/model";

const count = z.number().int().min(0).max(2_000_000_000);
export const importRow = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .refine((s) => !s.includes("\0")),
  published: z.iso
    .datetime()
    .refine(
      (s) =>
        Date.parse(s) <= Date.now() && Date.parse(s) >= Date.UTC(2000, 0, 1),
    ),
  platform: z.enum(platform),
  format: z.enum(["Carousel", "Photo", "Reel", "Story", "Video"]),
  postId: z
    .string()
    .regex(/^\d{1,40}$/)
    .optional(),
  handle: z
    .string()
    .regex(/^[a-z0-9._]{1,30}$/)
    .optional(),
  reach: count.min(1),
  likes: count,
  comments: count,
  saves: count,
  shares: count,
});
export type ImportRow = z.infer<typeof importRow>;
export const batchSchema = z.array(importRow).min(1).max(200);
export function recordKey(row: ImportRow) {
  if (row.postId) return row.platform + ":" + row.postId;
  return JSON.stringify([
    row.platform,
    row.handle,
    row.published,
    row.title.toLowerCase(),
  ]);
}
export function eligibleAccount(row: ImportRow, handle?: string) {
  return (
    !handle ||
    (row.platform === "Instagram" &&
      (!row.handle || row.handle === handle.toLowerCase()))
  );
}
