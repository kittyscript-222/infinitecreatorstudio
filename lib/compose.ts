import { z } from "zod";
export const referenceSchema = z
  .url({ protocol: /^https$/ })
  .max(1500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return !u.username && !u.password;
    } catch {
      return false;
    }
  });
export const outputs = ["Carousel", "Reel", "Story", "Newsletter"] as const;
export type Output = (typeof outputs)[number];
export function suggest(text: string): Output {
  if (/\b(newsletter|email|subscriber)\b/i.test(text)) return "Newsletter";
  if (/\b(behind the scenes|stories|poll|story)\b/i.test(text)) return "Story";
  if (/\b(demo|record|footage|video|film|show|reel|watch)\b/i.test(text))
    return "Reel";
  return "Carousel";
}
export function destination(format: Output, id: string) {
  if (format === "Newsletter") return "/audience/campaigns?from=" + id;
  return (
    (format === "Reel" ? "/reels/" : "/carousels/") +
    id +
    (format === "Story" ? "#stories" : "")
  );
}
