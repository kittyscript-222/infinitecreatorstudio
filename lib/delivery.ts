import type { Word } from "./edit";

// Compare each spoken word with its neighbours before music and leveling.
export function deliveryBeats(words: Word[], pcm: Float32Array, rate: number) {
  const levels = words.map(({ start, end }) => {
    const from = Math.max(0, Math.floor(start * rate)),
      to = Math.min(pcm.length, Math.floor(end * rate));
    let total = 0;
    for (let j = from; j < to; j++) total += pcm[j] ** 2;
    return Math.sqrt(total / Math.max(1, to - from));
  });
  const candidates = words.flatMap(({ start, end, word }, i) => {
    if (
      end - start < 0.13 ||
      end - start > 1.4 ||
      levels[i] < 0.02 ||
      word.length < 4 ||
      /^(that|just|with|this|like|from|have|your|then)\b/i.test(word)
    )
      return [];
    const local = levels
      .slice(Math.max(0, i - 5), i + 6)
      .filter((n) => n > 0.004)
      .sort((a, b) => a - b);
    if (local.length < 4) return [];
    const ratio = levels[i] / local[Math.floor(local.length / 2)];
    return ratio >= 1.6 ? [{ time: (start + end) / 2, ratio }] : [];
  });
  const beats: number[] = [];
  for (const c of candidates.sort((a, b) => b.ratio - a.ratio))
    if (beats.every((t) => Math.abs(t - c.time) > 5)) beats.push(c.time);
  return beats.sort((a, b) => a - b);
}
export function emphasisAt(
  beats: number[],
  from: number,
  to: number,
  t: number,
) {
  const beat = beats.find(
    (b) => b >= from + 0.7 && b <= to - 1.2 && b >= t - 1.1 && b <= t + 0.6,
  );
  if (beat === undefined) return 0;
  const x = (t - beat) / (t < beat ? 0.6 : 1.1);
  return (0.04 * (1 + Math.cos(Math.PI * x))) / 2;
}
export function shotList(words: Word[]) {
  const ideas = [
    [
      /\b(chart|numbers?|results?|growth|sales|percent|data)\b/i,
      "Show the source chart. Hide client identifiers.",
    ],
    [
      /\b(screen|click|app|tap|menu|settings|button)\b/i,
      "Record the exact action on screen.",
    ],
    [
      /\b(before|after|changed|difference)\b/i,
      "Match the framing of two before and after shots.",
    ],
    [
      /\b(notes?|plan|list|steps?|write|journal)\b/i,
      "Film the first step from above as you write it.",
    ],
    [
      /\b(walk|morning|office|desk|room|kitchen|studio)\b/i,
      "Use a wide shot of the place you mention.",
    ],
    [
      /\b(question|asked|reply|comment|message)\b/i,
      "Recreate the question as anonymous on-screen text.",
    ],
  ] as const;
  const kept = words.filter((w) => w.decision !== "cut");
  const rows: { at: number; line: string; tip: string }[] = [];
  for (const [i, w] of kept.entries()) {
    if (w.start < 2 || w.start < (rows.at(-1)?.at ?? -5) + 4) continue;
    const match = ideas.find(
      ([re, tip]) => re.test(w.word) && !rows.some((r) => r.tip === tip),
    );
    if (match)
      rows.push({
        at: w.start,
        line: kept
          .slice(Math.max(0, i - 2), i + 4)
          .map((k) => k.word)
          .join(" "),
        tip: match[1],
      });
    if (rows.length === 5) break;
  }
  return rows;
}
