import { campaignPack, type Adaptation, type Segment } from "./campaign-pack";
import { arrange, shortlist, type Strategy } from "./campaign-plan";
import { affinity } from "./editorial-lab";
import { storyBeats } from "./spoken-evidence";
import { overlaps } from "./creative-review";
export const mixTargets = {
  Reel: 10,
  Carousel: 5,
  Newsletter: 3,
  Story: 10,
  Conversation: 5,
  Promotion: 3,
} as const;
type Reader = {
  phrase: string;
  objection?: { concern: string; answer: string };
};
export function studioMix(
  clips: Segment[],
  date: string,
  plan: Strategy,
  reader?: Reader,
  offer?: string,
  leaders: string[] = [],
) {
  // Match privately, never interpolate customer interview notes into public copy.
  const context = [
    reader?.phrase,
    reader?.objection?.concern,
    offer,
    ...leaders,
  ].filter((v): v is string => !!v);
  const picks = [...shortlist(clips)]
    .map((i, rank) => {
      const hits = context.filter(
        (term) => affinity(term, clips[i].text).common.length >= 2,
      );
      return { i, rank: rank - Math.min(6, 3 * hits.length) };
    })
    .sort((a, b) => a.rank - b.rank)
    .map((row) => row.i);
  const selected = picks.map((i) => clips[i]);
  const base = campaignPack(selected, date, true);
  const items: Adaptation[] = [];
  function add(kind: Adaptation["kind"], body: string, indices: number[]) {
    const text = body.trim();
    if (!text || items.some((i) => i.kind === kind && i.body === text)) return;
    const group = items.filter((i) => i.kind === kind);
    if (
      overlaps([...group.map((i) => i.body), text]).some(
        (pair) => pair.second === group.length,
      )
    )
      return;
    items.push({
      kind,
      body: text,
      source: indices.map((i) => picks[i]),
      date,
      approved: false,
    });
  }
  for (const kind of ["Reel", "Story", "Newsletter"] as const) {
    for (const row of base.filter((i) => i.kind === kind)) {
      if (items.filter((i) => i.kind === kind).length === mixTargets[kind])
        break;
      add(kind, row.body, row.source);
    }
  }
  const passages = selected.map((s, i) => ({
    i,
    lines: s.text
      .trim()
      .split(/(?<=[.!?。！？])\s+/)
      .filter((l) => l.length > 5 && l.length <= 230),
  }));
  // Use adjacent excerpts until a complete deck is available. Keep all source references.
  const ordered = passages
    .slice()
    .sort((a, b) => selected[a.i].start - selected[b.i].start);
  for (
    let n = 0;
    n < ordered.length && items.filter((i) => i.kind === "Carousel").length < 5;
  ) {
    const batch = ordered.slice(
      n,
      n +
        Math.min(
          6,
          Math.max(
            1,
            Math.ceil(
              (ordered.length - n) /
                (5 - items.filter((i) => i.kind === "Carousel").length),
            ),
          ),
        ),
    );
    const lines = batch
      .flatMap((p) => p.lines.map((line) => ({ line, index: p.i })))
      .slice(0, 9);
    if (lines.length >= 5)
      add(
        "Carousel",
        lines.map(({ line }, i) => i + 1 + " · " + line).join("\n\n"),
        [...new Set(lines.map((l) => l.index))],
      );
    n += batch.length;
  }
  const prompts = [
    "Which part have you tried?",
    "What would you change first?",
    "Where do you get stuck?",
    "How does that compare with your experience?",
    "What would you like me to demonstrate next?",
  ];
  const calls = offer
    ? [
        "Ask me about " + offer + " if you want help applying this.",
        "Want to see how " + offer + " works? Send me your question.",
        "Is " +
          offer +
          " a fit for your situation? Tell me what you’re working on.",
      ]
    : [];
  for (const { i, lines } of passages) {
    if (!lines.length) continue;
    const hook = storyBeats(lines).first.text;
    const q = items.filter((i) => i.kind === "Conversation").length;
    if (q < prompts.length)
      add(
        "Conversation",
        hook +
          "\n\n" +
          (q === 0 && reader?.objection
            ? "What would you need to know before you try this?"
            : prompts[q]),
        [i],
      );
    const k = items.filter((i) => i.kind === "Promotion").length;
    if (k < calls.length)
      add(
        "Promotion",
        [
          hook,
          k === 1 && reader?.objection
            ? "What’s your biggest concern about getting started?"
            : "",
          calls[k],
        ]
          .filter(Boolean)
          .join("\n\n"),
        [i],
      );
  }
  return arrange(items, date, plan);
}
