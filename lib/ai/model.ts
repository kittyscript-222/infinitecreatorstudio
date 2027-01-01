import { typefaces } from "../typefaces";
import { collections, compositions, scenes } from "../carousel-templates";
import { focuses } from "../follow-up";
import { referenceSchema } from "../compose";
import { z } from "zod";
import { lint } from "./lint";
export const intents = ["Grow", "Brand", "Sell"] as const;
export const kinds = ["trend", "idea", "carousel", "reel"] as const;
export const platform = ["Instagram", "TikTok"] as const;
const directorSlot = z
  .object({ date: z.iso.date(), key: z.string().regex(/^[a-f0-9]{64}$/) })
  .optional();
export const requestSchema = z.object({
  director: directorSlot,
  key: z.uuid(),
  opening: z.string().trim().max(240).optional(),
  account: z.string().max(64).optional(),
  rewrite: z
    .object({
      prompt: z.string().trim().min(2).max(500),
      version: z.number().int().positive(),
    })
    .optional(),
  sourceId: z.uuid().optional(),
  starterId: z.string().max(40).optional(),
  formatId: z.string().max(40).optional(),
  avatarId: z.uuid().nullable().optional(),
  focus: z.enum(focuses).optional(),
  reference: referenceSchema.optional(),
  story: z.boolean().optional(),
  spoken: z.boolean().optional(),
  direction: z.number().int().min(0).max(9).optional(),
  campaignAngle: z.number().int().min(0).max(29).optional(),
  weekIndex: z.number().int().min(0).max(6).optional(),
  kind: z.enum(kinds),
  topic: z.string().trim().min(2).max(1800),
  intent: z.enum(intents),
  mode: z.enum(["Teach", "Story", "List"]),
  platform: z.enum(platform),
  count: z.number().int().min(6).max(10),
  offerId: z.uuid().optional(),
  ai: z.boolean(),
});
export type RequestData = z.infer<typeof requestSchema>;
export const copySchema = z.object({
  lines: z.array(z.string().trim().min(1).max(240)).min(3).max(10),
  caption: z.string().trim().min(1).max(1600),
  angle: z.string().max(450),
  variants: z.array(z.string().min(1).max(240)).length(3),
});
export type Copy = z.infer<typeof copySchema>;
export const slideLayout = z.object({
  template: z.enum(compositions).optional(),
  scene: z.enum(scenes).optional(),
  focusX: z.number().int().min(0).max(100).optional(),
  focusY: z.number().int().min(0).max(100).optional(),
  position: z.enum(["top", "middle", "bottom"]),
  alignment: z.enum(["inherit", "left", "center"]),
  scale: z.number().int().min(70).max(130),
  shade: z.number().int().min(50).max(90),
});
export type SlideLayout = z.infer<typeof slideLayout>;
export const styleSchema = z.object({
  template: z.enum(collections).optional(),
  byline: z.string().max(32).optional(),
  layouts: z.array(slideLayout.nullable()).max(10).optional(),
  photo: z.uuid().optional(),
  fonts: z.enum(typefaces),
  palette: z.array(z.string().regex(/^#[a-f0-9]{6}$/i)).length(3),
  alignment: z.enum(["left", "center"]),
  size: z.number().int().min(48).max(114),
});
export const draftSchema = copySchema.extend({
  dnaRevision: z.number().int().positive().optional(),
  director: directorSlot,
  avatarId: z.uuid().nullable().optional(),
  focus: z.enum(focuses).optional(),
  reference: referenceSchema.optional(),
  story: z.boolean().optional(),
  radarKey: z.string().max(80).optional(),
  brandId: z.string().max(64).optional(),
  parentId: z.uuid().optional(),
  intent: z.enum(intents),
  kind: z.enum(kinds),
  platform: z.enum(platform),
  mode: z.enum(["Teach", "Story", "List"]),
  style: styleSchema,
  topic: z.string().max(1800),
  source: z.string().max(250),
  links: z.array(z.url({ protocol: /^https$/ })).max(6),
  offerId: z.uuid().optional(),
  reader: z.string().max(2000),
  cuts: z.array(z.number().int().positive()).length(4).nullable().optional(),
  duration: z.number().int().min(15).max(60),
});
export type Draft = z.infer<typeof draftSchema>;
export const editable = draftSchema.pick({
  lines: true,
  caption: true,
  style: true,
  duration: true,
  cuts: true,
});
export type Kind = Draft["kind"];
export const paths = {
  trend: "/trends",
  idea: "/ideas",
  carousel: "/carousels",
  reel: "/reels",
};
export function check(d: Draft) {
  if (
    d.cuts &&
    (d.kind !== "reel" ||
      d.cuts.some((n, i) => n <= (d.cuts?.[i - 1] || 0) || n >= d.duration))
  )
    return "Keep the four cut times in order within the reel.";
  if (d.kind === "carousel" && (d.lines.length < 6 || d.lines.length > 10))
    return "A carousel needs 6 to 10 slides.";
  if (d.kind === "reel" && d.lines.length !== 5)
    return "Keep all five script beats.";
  if (d.lines[0].trim().split(/\s+/).length > 11)
    return "Keep the opening hook under 12 words.";
  return lint([...d.lines, d.caption, d.angle, ...d.variants].join("\n"));
}
export function score(d: Draft) {
  const hook = d.lines[0],
    text = d.lines.join(" "),
    words = hook.split(/\s+/).length;
  const lengths = d.lines.map((s) => s.split(/\s+/).length);
  const drop = lengths.indexOf(Math.max(...lengths));
  const topic = d.topic.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [];
  const hit = topic.filter((w) => text.toLowerCase().includes(w)).length;
  const dims = [
    ["Opening hook", words >= 4 && words < 12 ? 9 : 5, 25],
    ["Pacing", lengths[drop] > 27 ? 4 : lengths[drop] > 18 ? 7 : 9, 20],
    ["Share or DM", /share|send|message|\bdm\b/i.test(text) ? 9 : 4, 20],
    ["Save utility", /\bsave\b|\bstep\b|\btry\b|\d/i.test(text) ? 9 : 5, 20],
    [
      "Topic alignment",
      Math.min(10, Math.round(4 + (6 * hit) / Math.max(1, topic.length))),
      15,
    ],
  ] as const;
  return {
    dims,
    total: Math.round(dims.reduce((sum, [, v, w]) => sum + v * w, 0) / 10) / 10,
    drop: drop + 1,
    reader: d.reader || "Your intended reader",
    fixes: [
      {
        i: 0,
        reason: "Try a different opening",
        line: d.variants.find((v) => v !== hook) ?? d.variants[0],
      },
      {
        i: d.lines.length - 1,
        reason: "Give readers a reason to share",
        line: "Send this to someone who could use the same plan.",
      },
    ],
  };
}
export function beats(d: Draft) {
  const stops = d.cuts
    ? [0, ...d.cuts, d.duration]
    : [
        0,
        3,
        Math.round(d.duration * 0.31),
        Math.round(d.duration * 0.64),
        d.duration - Math.min(5, Math.floor(d.duration / 5)),
        d.duration,
      ];
  return d.lines.map((text, i) => ({
    text,
    start: stops[i],
    end: stops[i + 1],
    name: ["Hook", "Setup", "Method", "Example", "Close"][i],
  }));
}
