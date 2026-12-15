import { UserError } from "./user-error";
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
  if (!parts) throw new UserError("Expected valid caption timestamps.");
  return +parts[1] * 3600 + +parts[2] * 60 + +parts[3] + +parts[4] / 1000;
}
export function importSrt(text: string, duration: number, maxWords = 1000) {
  const words: Word[] = [];
  const vtt = /^WEBVTT(?:\s|$)/.test(text.trimStart());
  let last = 0;
  for (const block of text
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n[ \t]*\n/)) {
    const lines = block.trim().split("\n");
    if (vtt && /^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(lines[0])) continue;
    if (/^\d+$/.test(lines[0]) || (vtt && !lines[0].includes("-->")))
      lines.shift();
    const times = lines
      .shift()
      ?.trim()
      .split(/\s+-->\s+/);
    if (!times || times.length !== 2)
      throw new UserError("Choose an SRT or WebVTT file with timed captions.");
    const stamp = (t: string) =>
      seconds(vtt && /^\d{2}:\d{2}\./.test(t) ? "00:" + t : t);
    const start = stamp(times[0]),
      end = stamp(vtt ? times[1].split(/\s/)[0] : times[1]);
    if (start < last || end <= start || end > duration + 0.001)
      throw new UserError(
        "Use ordered, non-overlapping captions within the original cut.",
      );
    const content = lines
      .join(" ")
      .replace(/<[^>]*>/g, "")
      .trim();
    const pieces = (
      vtt
        ? content
            .replaceAll("&lt;", "<")
            .replaceAll("&gt;", ">")
            .replaceAll("&amp;", "&")
        : content
    ).split(/\s+/);
    if (
      !content ||
      pieces.some((w) => w.length > 100) ||
      words.length + pieces.length > maxWords
    )
      throw new UserError(
        `Use captions with 1 to ${maxWords.toLocaleString("en-US")} short words in total.`,
      );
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
  if (!words.length) throw new UserError("Choose a file with timed captions.");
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

// The speech worker returns the unmixed cut as 16 kHz signed mono PCM.
// Estimate word boundaries in audible time, excluding sustained pauses.
export function alignTranscript(text: string, pcm: Int16Array): Word[] {
  const tokens = text.trim().split(/\s+/);
  if (
    !text.trim() ||
    tokens.length > 1000 ||
    tokens.some((t) => t.length > 100)
  )
    throw new UserError(
      "Paste between 1 and 1,000 words, each up to 100 characters.",
    );
  const rate = 16000,
    block = 320;
  if (!pcm.length || pcm.length > 60 * rate)
    throw new UserError("Use a cut up to 60 seconds long.");
  const energy: number[] = [];
  for (let i = 0; i < pcm.length; i += block) {
    const end = Math.min(i + block, pcm.length);
    let sum = 0;
    for (let j = i; j < end; j++) sum += pcm[j] ** 2;
    energy.push(Math.sqrt(sum / (end - i)));
  }
  const sorted = [...energy].sort((a, b) => a - b);
  // Ignore isolated peaks and cap the noise floor for continuous speech.
  const loud = sorted[Math.floor(sorted.length * 0.95)];
  const threshold = Math.max(
    100,
    Math.min(sorted[Math.floor(sorted.length * 0.1)] * 2.5, loud * 0.32),
    loud * 0.07,
  );
  const runs: { start: number; end: number }[] = [];
  for (const [i, rms] of energy.entries()) {
    if (rms < threshold) continue;
    const start = i * block,
      end = Math.min(pcm.length, start + block);
    const prev = runs.at(-1);
    if (prev && start - prev.end < rate * 0.28) prev.end = end;
    else runs.push({ start, end });
  }
  const spans = runs.filter((r) => r.end - r.start >= rate * 0.06);
  const total = spans.reduce((a, r) => a + r.end - r.start, 0);
  if (!total)
    throw new UserError("No clear audio found. Import timed captions instead.");
  if (total < tokens.length * rate * 0.06)
    throw new UserError(
      "Too many words for the audible part of this cut. Shorten the transcript.",
    );
  // Weight longer words lightly. Snap each pause to the closest word
  // boundary so no word straddles a gap or appears twice after cleanup.
  const weights = tokens.map((t) =>
    Math.sqrt(Math.min(12, Array.from(t).length)),
  );
  const mass = weights.reduce((a, b) => a + b, 0);
  const words: Word[] = [];
  let index = 0,
    elapsed = 0,
    consumed = 0;
  for (const span of spans) {
    const first = index;
    const length = span.end - span.start;
    elapsed += length;
    let sum = 0;
    while (
      index < tokens.length &&
      (elapsed === total ||
        (consumed + weights[index] / 2) * total <= elapsed * mass)
    ) {
      sum += weights[index];
      consumed += weights[index++];
    }
    let start = span.start / rate,
      offset = 0;
    for (let i = first; i < index; i++) {
      offset += weights[i];
      const end =
        (i + 1 === index
          ? span.end
          : span.start + Math.round((length * offset) / sum)) / rate;
      words.push({ word: tokens[i], start, end });
      start = end;
    }
  }
  return words;
}

export function webVtt(srt: string) {
  return (
    "WEBVTT\n\n" +
    srt
      .trim()
      .split(/\n\n/)
      .map((block) => {
        const [id, times, ...lines] = block.split("\n");
        return [
          id,
          times.replaceAll(",", "."),
          ...lines.map((line) =>
            line
              .replaceAll("&", "&amp;")
              .replaceAll("<", "&lt;")
              .replaceAll(">", "&gt;"),
          ),
        ].join("\n");
      })
      .join("\n\n") +
    "\n"
  );
}
