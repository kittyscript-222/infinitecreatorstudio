import { shelves } from "./story-vault";
import { consensus } from "./edit-consensus";
import { z } from "zod";
import { affinity } from "./editorial-lab";

export const categories = [
  "Post",
  "Newsletter",
  "Transcript",
  "Personal story",
  "Brand guide",
  "Product",
  "FAQ",
  "Customer research",
  "Approved testimonial",
] as const;
export const sourceNote = z.object({
  id: z.uuid(),
  title: z
    .string()
    .trim()
    .min(1)
    .max(90)
    .refine((s) => !s.includes("\0")),
  category: z.enum(categories),
  shelf: z.enum(shelves).optional(),
  text: z
    .string()
    .trim()
    .min(12)
    .max(2400)
    .refine((s) => !s.includes("\0")),
  enabled: z.boolean(),
});
export const library = z.array(sourceNote).max(12);
export type SourceNote = z.infer<typeof sourceNote>;

const broad = new Set(
  "content post posts video videos reels reel carousel instagram tiktok audience business marketing brand social media creator creators create creating tips learn share guide advice".split(
    " ",
  ),
);
function distinctive(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{L}\p{N}]+/gu, (word) => (broad.has(word) ? " " : word));
}
// One complete paragraph per source. Never send the local title, ID, or search scores.
export function findSources(notes: SourceNote[], topic: string) {
  const query = distinctive(topic);
  const ranked = notes
    .filter((n) => n.enabled)
    .flatMap((n) => {
      const match = n.text
        .split(/\n\s*\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((text) => {
          const { common, score } = affinity(query, distinctive(text));
          const title = affinity(query, distinctive(n.title));
          return {
            text,
            common,
            score: common.length + score + 0.4 * title.common.length,
            relevant:
              common.length >= 2 ||
              (common.length === 1 &&
                (title.common.length > 0 || common[0].length >= 7)),
          };
        })
        .filter((p) => p.relevant)
        .sort((a, b) => b.score - a.score)[0];
      return match ? [{ ...match, category: n.category, id: n.id }] : [];
    })
    .sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  return ranked
    .filter((m) => {
      const key = m.text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 2);
}

export type CopyEdit = {
  id: string;
  kind: string;
  original: string[];
  revised: string[];
  captionBefore: string;
  captionAfter: string;
};
const words = (s: string) => s.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
const caption = (e: CopyEdit) => [e.captionBefore, e.captionAfter];
const close = (e: CopyEdit) => [
  e.original.at(-1) ?? "",
  e.revised.at(-1) ?? "",
];
const body = (e: CopyEdit) =>
  [e.original, e.revised].map((lines) => lines.slice(1, -1).join("\n"));
const average = (s: string) => words(s) / s.split("\n").length;
export const traits = [
  {
    id: "brief",
    note: "Keep captions concise and lead with the takeaway.",
    read: caption,
    match: (a: string, b: string) =>
      words(a) >= 24 && words(b) <= words(a) * 0.65,
  },
  {
    id: "detail",
    note: "Give the caption room for an extra detail from the brief.",
    read: caption,
    match: (a: string, b: string) =>
      words(b) >= 30 && words(b) >= words(a) * 1.6,
  },
  {
    id: "breaks",
    note: "Break longer captions into short paragraphs.",
    read: caption,
    match: (a: string, b: string) => !a.includes("\n") && /\n\s*\n/.test(b),
  },
  {
    id: "tags",
    note: "Leave hashtags out of the caption.",
    read: caption,
    match: (a: string, b: string) => /#[\p{L}\d]/u.test(a) && !b.includes("#"),
  },
  {
    id: "pace",
    note: "Give each beat one short sentence.",
    read: body,
    match: (a: string, b: string) =>
      average(a) >= 12 && average(b) < average(a) * 0.72,
  },
  {
    id: "ask",
    note: "Close with one question the reader can answer.",
    read: close,
    match: (a: string, b: string) => !a.includes("?") && b.trim().endsWith("?"),
  },
  {
    id: "direct",
    note: "End with a concrete action.",
    read: close,
    match: (a: string, b: string) => a.includes("?") && !b.includes("?"),
  },
  {
    id: "save",
    note: "Invite readers to save the post when it gives them something reusable.",
    read: close,
    match: (a: string, b: string) => !/^save\b/i.test(a) && /^save\b/i.test(b),
  },
];
export function copyPatterns(edits: CopyEdit[]) {
  const distinct = [...new Map(edits.map((e) => [e.id, e])).values()];
  return traits
    .flatMap(({ id, note, read, match }) => {
      const comparisons = distinct
        .map(read)
        .filter(([a, b]) => a.trim() && b.trim() && a.trim() !== b.trim());
      const sample = consensus(comparisons, ([a, b]) => match(a, b));
      if (!sample) return [];
      const count = sample.hits.length;
      return count >= 3 && count * 3 >= sample.total * 2
        ? [{ id, note, count, total: sample.total }]
        : [];
    })
    .sort((a, b) => b.count - a.count);
}
export function writingGuidance(
  edits: CopyEdit[],
  kind: string,
  muted: string[] = [],
) {
  return copyPatterns(edits.filter((e) => e.kind === kind))
    .filter((t) => !muted.includes(t.id) && !muted.includes(kind + "." + t.id))
    .slice(0, 3)
    .map((t) => t.note);
}

export const rhythmTraits = [
  { id: "contractions", note: "Contractions" },
  { id: "scene", note: "Scene setting" },
  { id: "aside", note: "Asides" },
  { id: "perspective", note: "Personal perspective" },
  { id: "questions", note: "Question style" },
] as const;
export function copyMutes(muted: string[] = []) {
  return ["carousel", "reel"].flatMap((kind) =>
    [...traits, ...rhythmTraits]
      .filter((t) => muted.includes(t.id) || muted.includes(kind + "." + t.id))
      .map((t) => kind + "." + t.id),
  );
}
