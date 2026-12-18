import { affinity } from "./editorial-lab";
import type { SourceNote } from "./creative-memory";
import type { PostIdea } from "./post-ideas";
export const shelves = [
  "Transformation",
  "Client breakthrough",
  "Mistake",
  "Opinion",
  "Behind the scenes",
  "Framework",
  "Question",
] as const;
export type Shelf = (typeof shelves)[number];
const cues: Record<Shelf, RegExp> = {
  Transformation:
    /\b(used to|finally|changed|went from|before i|turning point)\b/i,
  "Client breakthrough": /\b(client|customer|student|patient)\b/i,
  Mistake: /\b(wrong|mistake|failed|regret|lesson|wish i|lost)\b/i,
  Opinion: /\b(disagree|my take|unpopular|believe|everyone says|contrary)\b/i,
  "Behind the scenes":
    /\b(routine|yesterday|morning|desk|day|filmed|backstage)\b/i,
  Framework: /\b(steps?|method|recipe|framework|process|step by step)\b/i,
  Question: /\?|\b(often asked|people ask|faq)\b/i,
};
export function classifyStory(text: string): Shelf {
  return (
    (
      [
        "Client breakthrough",
        "Mistake",
        "Question",
        "Framework",
        "Opinion",
        "Transformation",
      ] as const
    ).find((k) => cues[k].test(text)) ?? "Behind the scenes"
  );
}
export const storyPrompts: Record<Shelf, string> = {
  Transformation:
    "Describe the moment something changed and what you do differently now.",
  "Client breakthrough":
    "Explain the method without identifying a client or claiming a result.",
  Mistake: "Open with the decision you would undo. Show the correction.",
  Opinion: "State your position, then explain the observation behind it.",
  "Behind the scenes": "Show one step that usually happens off camera.",
  Framework: "Demonstrate your process with one example.",
  Question: "Lead with the exact question. Give the shortest useful answer.",
};
export function storyIdeas(notes: SourceNote[], enabled: boolean): PostIdea[] {
  if (!enabled) return [];
  return notes
    .filter((n) => n.enabled && n.category === "Personal story")
    .map((n) => {
      const type = n.shelf ?? classifyStory(n.text);
      return {
        origin: "Story vault",
        title: n.title,
        topic: n.text.slice(0, 1600) + "\n" + storyPrompts[type],
        detail: storyPrompts[type],
        platform: "Instagram",
        mode: "Story",
        intent: "Brand",
      };
    });
}
export function explainIdea(
  idea: PostIdea,
  groups: { label: string; items: string[]; origin?: string }[],
) {
  const hits = groups.flatMap((g) => {
    if (g.origin === idea.origin) return [];
    const best = g.items
      .map((text) =>
        affinity(idea.title + " " + idea.topic + " " + idea.detail, text),
      )
      .sort((a, b) => b.common.length - a.common.length)[0];
    return best && best.common.length >= 2
      ? [g.label + " · " + best.common.slice(0, 3).join(", ")]
      : [];
  });
  const format =
    idea.mode === "List"
      ? "Carousel · give each step its own slide."
      : idea.mode === "Story"
        ? "Reel · tell one scene first, then explain the change."
        : "Carousel · pair the explanation with an example.";
  const aim =
    idea.intent === "Sell"
      ? "Answer one objection and measure qualified replies."
      : idea.intent === "Brand"
        ? "Share your reasoning and watch for follow-up questions."
        : "Give someone a reason to share or save the post.";
  return { hits, format, aim };
}

export type IdeaReason = ReturnType<typeof explainIdea>;
