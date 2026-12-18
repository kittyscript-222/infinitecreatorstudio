import { shortlist, clipArc, clipNotes } from "./campaign-plan";
import type { Segment } from "./campaign-pack";
const cues = [
  [
    "Objection",
    /\b(?:too (?:late|expensive|hard)|what if|worried about|can['’]t afford|don['’]t have time|is it worth)\b/i,
    "Sell",
    "Someone weighing a decision",
    "Answers a reason to hesitate.",
  ],
  [
    "Invitation",
    /\b(?:sign up|book a|enroll|join us|send me|dm me|register for)\b/i,
    "Sell",
    "Someone ready to act",
    "Offers a specific next step.",
  ],
  [
    "Tutorial",
    /\b(?:step (?:one|1|two|2)|here['’]s how|first,|start by|next,|how to)\b/i,
    "Grow",
    "A beginner looking for a method",
    "Gives the viewer a step to try.",
  ],
  [
    "Story",
    /\b(?:years? ago|I remember|I realized|I used to|the first time|last week|yesterday|when I)\b/i,
    "Brand",
    "Someone relating to your experience",
    "Opens a personal scene.",
  ],
  [
    "Explanation",
    /\b(?:because|the reason|which means|that['’]s why|for example)\b/i,
    "Grow",
    "Someone looking for an explanation",
    "Connects an idea to a reason or example.",
  ],
  [
    "Quote",
    /\b(?:said|told me|in the words of)\b|[“”]/i,
    "Brand",
    "Someone looking for a memorable line",
    "Contains a quoted perspective.",
  ],
] as const;
export function clipBrief(text: string) {
  const match = cues.find(([, test]) => test.test(text));
  const pattern = match?.[1];
  const [category, , goal, reader, reason] = match ?? [
    "Perspective",
    null,
    "Brand",
    "Someone getting to know your point of view",
    "Review the main point before sharing.",
  ];
  const sentences = text.trim().split(/(?<=[.?!])\s+/);
  const excerpt =
    sentences.find(
      (s) => pattern?.test(s) && s.length <= 100 && s.length >= 12,
    ) ?? sentences[0];
  const title =
    excerpt.length > 100
      ? excerpt.slice(0, 100).replace(/\s+\S*$/, "") + "…"
      : excerpt;
  const clean =
    !/^(?:and|he|she|it|that|they|this|so then|like i said|as i said|anyway|but)\b/i.test(
      text.trim(),
    );
  const standalone =
    clean &&
    text.trim().split(/\s+/).length >= 8 &&
    /[.!?]["”’)]?$/.test(text.trim());
  return { category, goal, reader, reason, title, standalone };
}
export const clipGoals = ["Mix", "Grow", "Brand", "Sell"] as const;
export function highlightSet(clips: Segment[], goal: string) {
  const distinct = shortlist(clips);
  const ranked = [...distinct]
    .flatMap((i) => {
      const c = clips[i],
        brief = clipBrief(c.text);
      if (!brief.standalone || (goal !== "Mix" && goal !== brief.goal))
        return [];
      return [
        { i, ...brief, score: clipArc(c).score - clipNotes(c).length * 2 },
      ];
    })
    .sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const lead = ranked.filter((r) => {
    if (seen.has(r.category)) return false;
    seen.add(r.category);
    return true;
  });
  return [...lead, ...ranked.filter((c) => !lead.includes(c))].slice(0, 5);
}
