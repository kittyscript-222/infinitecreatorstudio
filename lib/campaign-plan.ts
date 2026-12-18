import { arc } from "./spoken-evidence";
import { z } from "zod";
import { kinds, type Adaptation, type Segment } from "./campaign-pack";
import { platform, type RequestData } from "./ai/model";
import { overlaps } from "./creative-review";

export const strategy = z.object({
  intent: z.enum(["Grow", "Brand", "Sell"]),
  platform: z.enum(platform),
  offerId: z.uuid().optional(),
  avatarId: z.uuid().optional(),
  cadence: z.union([z.literal(2), z.literal(3), z.literal(5), z.literal(7)]),
});
export type Strategy = z.infer<typeof strategy>;
export const initial: Strategy = {
  intent: "Grow",
  platform: "Instagram",
  cadence: 7,
};
export const day = z.iso
  .date()
  .refine((v) => v >= "2000-01-01" && v <= "2100-12-31");
const snapshot = z
  .object({
    version: z.literal(1),
    strategy,
    start: day,
    original: z
      .array(
        z.object({
          text: z.string().max(100000),
          start: z.number().nonnegative(),
          length: z.number().positive(),
        }),
      )
      .min(1)
      .max(200),
    items: z
      .array(
        z.object({
          kind: z.enum(kinds),
          body: z.string().max(150000),
          date: day,
          source: z.array(z.number().int().nonnegative()).min(1).max(6),
        }),
      )
      .min(1)
      .max(53),
  })
  .refine((data) =>
    data.items.every((i) => i.source.every((n) => n < data.original.length)),
  );
export function recover(input: unknown) {
  const data = snapshot.parse(input);
  return { ...data, items: data.items.map((i) => ({ ...i, approved: false })) };
}
export function adaptationSettings(
  plan: Strategy,
): Pick<RequestData, "intent" | "platform" | "offerId" | "avatarId"> {
  const { intent, platform, offerId, avatarId } = plan;
  return { intent, platform, offerId, avatarId };
}
// Rotate formats and leave space between adaptations of the same recording.
export function arrange(items: Adaptation[], first: string, plan: Strategy) {
  const remaining = items.slice(),
    result: Adaptation[] = [];
  const order =
    plan.intent === "Grow"
      ? ["Reel", "Carousel", "Story", "Post", "Newsletter"]
      : plan.intent === "Brand"
        ? ["Carousel", "Post", "Reel", "Newsletter", "Story"]
        : ["Post", "Story", "Reel", "Carousel", "Newsletter"];
  while (remaining.length) {
    const recent = result.slice(-3).reverse();
    const penalty = (item: Adaptation) =>
      recent.reduce(
        (n, prior, i) =>
          n +
          (prior.kind === item.kind ? 5 : 0) * (3 - i) +
          (item.source.some((s) => prior.source.includes(s)) ? 9 : 0) * (3 - i),
        item.kind === "Conversation"
          ? 3
          : item.kind === "Promotion"
            ? 5
            : order.indexOf(item.kind),
      );
    let best = 0,
      min = Infinity;
    remaining.forEach((item, i) => {
      const score = penalty(item);
      if (score < min) {
        min = score;
        best = i;
      }
    });
    const [item] = remaining.splice(best, 1);
    const date = new Date(
      Date.parse(day.parse(first) + "T00:00:00Z") +
        86400000 * Math.floor((result.length * 7) / plan.cadence),
    )
      .toISOString()
      .slice(0, 10);
    result.push({ ...item, date, approved: false });
  }
  return result;
}
export function clipNotes(clip: Segment) {
  const text = clip.text.trim(),
    notes: string[] = [];
  if (!text) return ["Add captions to evaluate this clip."];
  if (/^(and|but|it|they|because|so|also|then|that|which)\b/i.test(text))
    notes.push("Check the opening for missing context.");
  if (!/[.?!。？！][”"’)]?$/.test(text))
    notes.push("Listen for a cut-off ending.");
  if (text.split(/\s+/).length > clip.length * 3.5)
    notes.push("Fast speech. Check subtitle reading time.");
  if (/\b(um|uh|erm)\b/i.test(text.slice(0, 40)))
    notes.push("Check the opening for a false start.");
  return notes;
}
export function clipArc(c: Segment) {
  const words = c.text.trim().split(/\s+/);
  return arc(
    words.slice(0, 16).join(" "),
    words.slice(Math.max(1, Math.floor(words.length * 0.55))).join(" "),
    words.length,
    c.length,
  );
}
export function shortlist(clips: Segment[]) {
  const matches = overlaps(clips.map((c) => c.text));
  const ranked = clips
    .flatMap((c, i) => {
      const text = c.text.trim();
      if (text.length < 8) return [];
      const score =
        clipArc(c).score +
        Number(/[?？0-9]/.test(text.slice(0, 100))) +
        Number(/\b(instead|learned|because|result|changed)\b/i.test(text)) -
        clipNotes(c).length * 3;
      return [{ i, score, text: text.toLowerCase().replace(/\s+/g, " ") }];
    })
    .sort((a, b) => b.score - a.score);
  const keep = new Set<number>(),
    seen = new Set<string>();
  for (const { i, text } of ranked) {
    if (
      seen.has(text) ||
      matches.some(
        (m) =>
          (m.first === i && keep.has(m.second)) ||
          (m.second === i && keep.has(m.first)),
      )
    )
      continue;
    keep.add(i);
    seen.add(text);
    if (keep.size === 20) break;
  }
  return keep;
}

// Compare finished copy within each format. Reusing a clip across formats is intentional.
export function campaignReview(items: Adaptation[]) {
  const normalized = items.map(
    (i) =>
      i.body
        .normalize("NFKC")
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu)
        ?.join(" ") ?? "",
  );
  const notes = items.map((item) => {
    const warnings: string[] = [];
    if (!item.body.trim()) warnings.push("Add copy before approving.");
    if (!day.safeParse(item.date).success)
      warnings.push("Choose a valid date.");
    if (item.body.trim().length > 1800)
      warnings.push(
        "Over the Studio brief limit. Shorten to 1,800 characters or export in full.",
      );
    return warnings;
  });
  const coverage = new Map(
    overlaps(normalized).map((p) => [p.first + ":" + p.second, p.percent]),
  );
  const repeats: number[][] = items.map(() => []);
  items.forEach((item, i) => {
    for (let j = 0; j < i; j++) {
      if (item.kind !== items[j].kind) continue;
      const exact = normalized[i] && normalized[i] === normalized[j];
      const shared = coverage.get(j + ":" + i);
      if (exact || shared) {
        for (const [a, b] of [
          [i, j],
          [j, i],
        ]) {
          repeats[a].push(b);
          notes[a].push(
            (exact ? "Same wording as draft " : "Similar wording to draft ") +
              (b + 1) +
              (exact
                ? "."
                : " · " +
                  shared +
                  "% of the shorter set of word pairs overlaps."),
          );
        }
      }
      if (item.date === items[j].date && day.safeParse(item.date).success) {
        notes[i].push("Same format and date as draft " + (j + 1) + ".");
        notes[j].push("Same format and date as draft " + (i + 1) + ".");
      }
    }
  });
  return { notes, repeats };
}
