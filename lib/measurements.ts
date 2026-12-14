import { z } from "zod";

export const fields = [
  "reach",
  "likes",
  "comments",
  "saves",
  "shares",
] as const;
export type Field = (typeof fields)[number];
const count = z.number().int().min(0).max(2_000_000_000);
export const measurements = z.object({
  reach: count.min(1),
  likes: count,
  comments: count,
  saves: count,
  shares: count,
});
export type Counts = z.infer<typeof measurements>;
export type Snapshot = Counts & { at: string };
export const editRequest = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("edit"),
    id: z.uuid(),
    revision: z.number().int().positive(),
    counts: measurements,
  }),
  z.object({
    type: z.literal("complete"),
    connection: z.uuid(),
    external: z.string().regex(/^ig:\d{1,40}$/),
    counts: measurements,
    format: z.enum(["Photo", "Carousel", "Reel", "Video"]),
  }),
]);
export type EditRequest = z.infer<typeof editRequest>;
export function hasValue(values: Partial<Counts>, key: Field) {
  return key === "reach" ? !!values.reach : values[key] != null;
}
export function matchesObserved(observed: Partial<Counts>, requested: Counts) {
  return fields.every(
    (key) => !hasValue(observed, key) || observed[key] === requested[key],
  );
}
export function reactions(counts: Counts) {
  return counts.likes + counts.comments + counts.saves + counts.shares;
}
export function engagement(counts: Counts) {
  return counts.reach ? (100 * reactions(counts)) / counts.reach : 0;
}
export function change(n: number, suffix = "") {
  // A tiny decline can round to negative zero when shown in percentage points.
  if (Math.abs(n) < 0.005) return "0" + suffix;
  return (
    (n > 0 ? "+" : "") +
    n.toLocaleString("en-US", { maximumFractionDigits: 2 }) +
    suffix
  );
}
