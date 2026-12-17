import type { Word } from "./edit";
import type { Source, Shot } from "./rough-cut";

// Anchor inserts to words the creator actually says. Do not replace
// explicitly selected insert shots, the opening or the closing line.
export function spokenInserts(
  sources: Source[],
  shots: Shot[],
  words: Word[],
): Shot[] | undefined {
  if (sources.length < 2 || !words.length || shots.some((s) => s.source !== 0))
    return;
  const names = sources.map(
    (s) =>
      new Set(
        (
          s.name
            .replace(/\.[^.]+$/, "")
            .toLowerCase()
            .match(/\p{L}{4,}/gu) ?? []
        ).filter(
          (t) =>
            ![
              "video",
              "footage",
              "clip",
              "final",
              "export",
              "take",
              "movie",
              "camera",
              "with",
              "from",
              "roll",
              "edited",
              "screenrecording",
            ].includes(t),
        ),
      ),
  );
  const duration = shots.reduce((n, s) => n + s.length, 0);
  if (duration > sources[0].duration) return;
  const candidates = words
    .flatMap((w, i) => {
      if (w.decision === "cut" || w.start < 2 || duration - w.start < 3)
        return [];
      const term = w.word.toLowerCase().replace(/[^\p{L}]/gu, "");
      return sources.flatMap((s, id) => {
        if (!id || !names[id].has(term) || s.duration < 1.2) return [];
        const frame = s.samples.reduce<(typeof s.samples)[number] | undefined>(
          (best, x) => (!best || x.quality > best.quality ? x : best),
          undefined,
        );
        const context = new Set(
          words
            .slice(Math.max(0, i - 4), i + 5)
            .filter((x) => x.decision !== "cut")
            .map((x) => x.word.toLowerCase().replace(/[^\p{L}]/gu, "")),
        );
        const hits = [...names[id]].filter((t) => context.has(t)).length;
        return [
          {
            source: id,
            at: w.start - 0.18,
            score: hits * 100 + (frame?.quality ?? 0),
            center: frame?.time ?? s.duration / 2,
          },
        ];
      });
    })
    .sort((a, b) => b.score - a.score);
  const chosen: { source: number; at: number; until: number; start: number }[] =
    [];
  const boundaries: number[] = [];
  let total = 0;
  for (const s of shots) {
    total += s.length;
    boundaries.push(total);
  }
  for (const c of candidates) {
    const until = Math.min(
      duration - 1.5,
      c.at + Math.min(2.6, sources[c.source].duration),
    );
    if (
      until - c.at < 1.2 ||
      boundaries.some(
        (b) => Math.abs(b - c.at) < 0.25 || Math.abs(b - until) < 0.25,
      ) ||
      chosen.some(
        (x) =>
          x.source === c.source || (x.at < until + 2 && x.until > c.at - 2),
      )
    )
      continue;
    chosen.push({
      ...c,
      until,
      start: Math.max(
        0,
        Math.min(
          c.center - (until - c.at) / 2,
          sources[c.source].duration - (until - c.at),
        ),
      ),
    });
    if (chosen.length >= Math.max(1, Math.floor(duration / 6))) break;
  }
  if (!chosen.length) return;
  const times = [
    0,
    ...boundaries,
    ...chosen.flatMap((c) => [c.at, c.until]),
  ].sort((a, b) => a - b);
  return times.slice(0, -1).map((at, i) => {
    const insert = chosen.find((c) => c.at <= at && c.until > at);
    const beat = shots[boundaries.findIndex((end) => end > at)].beat;
    return {
      beat,
      source: insert?.source ?? 0,
      start: insert ? insert.start + (at - insert.at) : at,
      length: times[i + 1] - at,
    };
  });
}

export type Story = {
  name: string;
  from: number;
  to: number;
  opening: string;
  ending: string;
  why: string;
};
const sentence = /[.!?…。！？]["’”')\]]?$/u;
const question = /[?？]["’”')\]]?$/u;

// Audition complete contiguous passages. Never splice a reply onto a
// different question or reorder the speaker's words.
export function storyOptions(words: Word[], length: number): Story[] {
  if (words.length < 7) return [];
  const options: Story[] = [];
  const starts = [0],
    ends: number[] = [];
  words.forEach((w, i) => {
    if (sentence.test(w.word)) {
      if (!question.test(w.word)) ends.push(i);
      if (i + 1 < words.length && !question.test(w.word)) starts.push(i + 1);
    }
  });
  const passages: (Omit<Story, "name" | "why"> & {
    hook: number;
    payoff: number;
    question: boolean;
  })[] = [];
  for (const i of starts) {
    if (
      /^(and|but|then|because|it|they|which|so|also|however|therefore|instead)\b/i.test(
        words[i].word,
      )
    )
      continue;
    for (const j of ends) {
      if (j < i + 6) continue;
      if (j > i + 160) break;
      const from = Math.max(words[i - 1]?.end ?? 0, words[i].start - 0.1);
      const to = Math.min(
        words[j + 1]?.start ?? length,
        words[j].end + 0.18,
        length,
      );
      if (
        to - from < 4 ||
        to - from > length - 0.3 ||
        to < words[j].end ||
        from > words[i].start
      )
        continue;
      const opening = words
        .slice(i, Math.min(j + 1, i + 8))
        .map((w) => w.word)
        .join(" ");
      const ending = words
        .slice(Math.max(i, j - 7), j + 1)
        .map((w) => w.word)
        .join(" ");
      const hook =
        Number(/\d|^(?:how|why|what|when|watch|try|stop)\b/i.test(opening)) +
        Number(
          words
            .slice(i, Math.min(j + 1, i + 14))
            .some((w) => question.test(w.word)),
        );
      const payoff = Number(
        /\d|\b(try|start|use|learned|result|changed|saved|finally|now)\b/i.test(
          ending,
        ),
      );
      passages.push({
        from,
        to,
        opening,
        ending,
        hook,
        payoff,
        question: words
          .slice(i, Math.min(j, i + 24))
          .some((w) => question.test(w.word) && w.start < from + 6),
      });
    }
  }
  for (const [name, why, target] of [
    ["Quick takeaway", "One short idea with a complete ending.", 9],
    ["Question & answer", "Keep a question and its reply together.", 18],
    ["Full story", "Leave room for context and the conclusion.", 35],
  ] as const) {
    const cost = (p: (typeof passages)[number]) =>
      Math.abs(p.to - p.from - target) / target -
      0.12 * p.hook -
      0.15 * p.payoff;
    const best = passages
      .filter(
        (p) =>
          (target !== 18 || p.question) &&
          !options.some(
            (o) => Math.abs(o.from - p.from) + Math.abs(o.to - p.to) < 2,
          ),
      )
      .sort((a, b) => cost(a) - cost(b))[0];
    if (best) options.push({ ...best, name, why });
  }
  return options;
}
