import { beats, type Draft } from "./ai/model";
import { arrangeLayouts } from "./draft-edits";
import { contrast } from "./design";

export const wordCount = (line: string) => line.match(/\S+/gu)?.length ?? 0;

// Reserve one second per beat. Allocate remaining whole seconds to the
// greatest shortfall, keeping the requested running time exact.
export function fitBeats(lines: string[], duration: number) {
  if (
    lines.length !== 5 ||
    !Number.isInteger(duration) ||
    duration < 15 ||
    duration > 60
  )
    return;
  const weights = lines.map(
    (line) =>
      wordCount(line) + 0.5 * (line.match(/[.!?…]+(?=\s)/gu)?.length ?? 0),
  );
  if (weights.some((n) => !n)) return;
  const sum = weights.reduce((a, b) => a + b);
  const lengths = weights.map(() => 1);
  for (let t = lengths.length; t < duration; t++) {
    const gaps = weights.map((w, i) => (duration * w) / sum - lengths[i]);
    lengths[gaps.indexOf(Math.max(...gaps))]++;
  }
  let time = 0;
  return lengths.slice(0, -1).map((n) => (time += n));
}

export function fromReading(ends: number[]) {
  if (
    ends.length !== 5 ||
    ends.some((v, i) => !Number.isFinite(v) || v <= (ends[i - 1] ?? 0))
  )
    return;
  const duration = Math.round(ends[4]);
  if (duration < 15 || duration > 60) return;
  const cuts = ends.slice(0, 4).map((n) => Math.round(n));
  if (cuts.some((n, i) => n <= (cuts[i - 1] ?? 0) || n >= duration)) return;
  return { duration, cuts };
}

export function paceReview(d: Draft, pace: number) {
  return beats(d).map(({ start, end, text, name }) => {
    const words = wordCount(text);
    const seconds = end - start;
    return {
      name,
      words,
      seconds,
      wpm: Math.round((words * 60) / seconds),
      excess: Math.max(0, words - Math.floor((pace * seconds) / 60)),
    };
  });
}

export function splitSlide(d: Draft, index: number) {
  if (d.kind !== "carousel" || d.lines.length >= 10 || !d.lines[index]) return;
  const text = d.lines[index].trim();
  const options = Array.from(text.matchAll(/\s+/gu), (m) => {
    const left = text.slice(0, m.index),
      right = text.slice(m.index).trimStart();
    const penalty = /[.!?…][”"']?$/.test(left)
      ? 0
      : /[,;:]/.test(left.slice(-1))
        ? 0.14
        : 0.28;
    return {
      left,
      right,
      cost: Math.abs(left.length - right.length) / text.length + penalty,
    };
  }).filter(
    ({ left, right }) =>
      wordCount(left) >= 2 &&
      wordCount(right) >= 2 &&
      (index !== 0 || wordCount(left) <= 11),
  );
  const best = options.sort((a, b) => a.cost - b.cost)[0];
  if (!best) return;
  const lines = d.lines.slice();
  lines.splice(index, 1, best.left, best.right);
  return {
    ...d,
    lines,
    style: {
      ...d.style,
      layouts: arrangeLayouts(d, index, "duplicate")?.slice(0, lines.length),
    },
  };
}

export function readableInk(paper: string) {
  return contrast([paper, "#141820"]) >= 4.5
    ? "#141820"
    : contrast([paper, "#ffffff"]) >= 4.5
      ? "#ffffff"
      : "#000000";
}

// Match literal text, including dollar signs in prices. Never edit metadata.
export function replaceCopy(
  d: Draft,
  find: string,
  replacement: string,
  caption: boolean,
) {
  let count = 0;
  const change = (text: string) => {
    if (!find.trim()) return text;
    const parts = text.split(find);
    count += parts.length - 1;
    return parts.join(replacement);
  };
  const next = {
    ...d,
    lines: d.lines.map(change),
    caption: caption ? change(d.caption) : d.caption,
  };
  return { next, count };
}
