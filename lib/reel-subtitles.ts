import type { Word } from "./edit";
import type { Shot } from "./rough-cut";

// Preserve word corrections across picture-only changes and contiguous splits.
export function audioSequence(shots: Shot[]) {
  const spans: Pick<Shot, "source" | "start" | "length">[] = [];
  for (const { source, start, length } of shots) {
    const prev = spans.at(-1);
    if (
      prev &&
      prev.source === source &&
      Math.abs(prev.start + prev.length - start) < 0.000001
    )
      prev.length += length;
    else spans.push({ source, start, length });
  }
  return spans.map(({ source, start, length }) => [
    source,
    Math.round(start * 1e6),
    Math.round(length * 1e6),
  ]);
}

function seconds(stamp: string) {
  const parts = /^(\d{2}):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(stamp);
  if (!parts) throw Error("Expected SRT timestamps.");
  return +parts[1] * 3600 + +parts[2] * 60 + +parts[3] + +parts[4] / 1000;
}
export function importSrt(text: string, duration: number) {
  const words: Word[] = [];
  let last = 0;
  for (const block of text
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n[ \t]*\n/)) {
    const lines = block.trim().split("\n");
    if (/^\d+$/.test(lines[0])) lines.shift();
    const times = lines
      .shift()
      ?.trim()
      .split(/\s+-->\s+/);
    if (!times || times.length !== 2)
      throw Error("Choose an SRT file with numbered, timed captions.");
    const start = seconds(times[0]),
      end = seconds(times[1]);
    if (start < last || end <= start || end > duration + 0.001)
      throw Error(
        "Use ordered, non-overlapping captions within the original cut.",
      );
    const content = lines
      .join(" ")
      .replace(/<[^>]*>/g, "")
      .trim();
    const pieces = content.split(/\s+/);
    if (
      !content ||
      pieces.some((w) => w.length > 100) ||
      words.length + pieces.length > 1000
    )
      throw Error("Use captions with 1 to 1,000 short words in total.");
    const boundary = (i: number) => start + ((end - start) * i) / pieces.length;
    pieces.forEach((word, i) =>
      words.push({
        word,
        start: boundary(i),
        end: i === pieces.length - 1 ? end : boundary(i + 1),
      }),
    );
    last = end;
  }
  return words;
}

// Map onto the original transcript rather than repeatedly rounding already trimmed
// timestamps. Decline ambiguous matches when the same source range occurred twice.
export function retimeWords(
  original: Shot[],
  next: Shot[],
  words: Word[],
): Word[] | undefined {
  let cursor = 0;
  const ranges = audioSequence(original).map(([source, start, length]) => {
    const at = cursor;
    cursor += length;
    return { source, start, end: start + length, at };
  });
  const intervals: { start: number; end: number }[] = [];
  for (const shot of next) {
    const start = Math.round(shot.start * 1e6),
      length = Math.round(shot.length * 1e6);
    const matches = ranges.filter(
      (r) =>
        r.source === shot.source &&
        r.start <= start &&
        start + length <= r.end + 1,
    );
    if (matches.length !== 1) return;
    const r = matches[0],
      a = r.at + start - r.start;
    const previous = intervals.at(-1);
    if (previous && Math.abs(previous.end - a) <= 1) previous.end = a + length;
    else intervals.push({ start: a, end: a + length });
  }
  const result: Word[] = [];
  let offset = 0;
  for (const interval of intervals) {
    const a = interval.start / 1e6,
      b = interval.end / 1e6;
    for (const w of words) {
      const start = Math.max(w.start, a),
        end = Math.min(w.end, b);
      if (end - start < 0.001) continue;
      result.push({
        ...w,
        start: offset + (start - a),
        end: offset + (end - a),
      });
      if (result.length > 1000) return;
    }
    offset += b - a;
  }
  return result;
}
