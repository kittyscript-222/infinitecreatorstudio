import { deliveryBeats } from "./delivery";
import type { Word } from "./edit";

export function openingWords(words: Word[], limit = 8) {
  const first = words[0];
  const phrase: string[] = [];
  if (first && first.start < 1.5)
    for (const w of words) {
      if (
        w.start > 2.8 ||
        [...phrase, w.word].join(" ").length > 42 ||
        phrase.length >= limit
      )
        break;
      phrase.push(w.word);
      if (/[.!?]$/.test(w.word)) break;
    }
  // A lone timed caption is not a headline. Keep its original in/out points.
  if (phrase.length < 2) phrase.length = 0;
  return phrase;
}

export function hookHold(hook: string) {
  return Math.max(1.6, Math.min(3, hook.length / 15 + 0.5));
}

// Time cues on the finished cut, after trims, speed changes and removed words.
export function direction(
  words: Word[],
  pcm: Float32Array,
  rate: number,
  duration: number,
  cuts: number[],
  cues?: import("./auto-cues").Cues,
) {
  const phrase = openingWords(words, cues?.opening);
  const hook = phrase.join(" ");
  const hold = Math.min(duration, hookHold(hook));
  const peaks = deliveryBeats(words, pcm, rate);
  const events: { time: number; score: number }[] = peaks.map((time) => ({
    time,
    score: 5,
  }));
  for (const [i, w] of words.entries()) {
    if (cues?.accents.includes(w.word))
      events.push({ time: (w.start + w.end) / 2, score: 6 });
    const prev = words[i - 1];
    if (prev && w.start - prev.end > 0.36)
      events.push({ time: w.start + 0.32, score: 2 });
    if (
      /^(but|instead|because|first|finally|remember|why|here’s|here's|imagine|watch|step|then|now)\b/i.test(
        w.word,
      )
    )
      events.push({ time: w.start + 0.3, score: 3 });
  }
  // Speech detection can be unavailable. Compare short RMS windows with
  // their local floor. Constant noise and silence should never trigger zooms.
  const levels: number[] = [];
  const step = Math.round(rate * 0.2);
  for (let a = 0; a < pcm.length; a += step) {
    let energy = 0;
    for (let i = a; i < Math.min(a + step, pcm.length); i += 4)
      energy += pcm[i] * pcm[i];
    levels.push(Math.sqrt((4 * energy) / step));
  }
  levels.forEach((v, i) => {
    if (v < 0.018 || v < levels[i - 1] || v < levels[i + 1]) return;
    const floor =
      levels.slice(Math.max(0, i - 6), i).sort((a, b) => a - b)[2] ?? v;
    if (v > floor * 1.65) events.push({ time: i * 0.2 + 0.1, score: 1 });
  });
  const beats: number[] = [];
  for (const { time } of events.sort((a, b) => b.score - a.score)) {
    if (
      time < Math.max(2.8, hold + 0.6) ||
      time > duration - 1.65 ||
      cuts.some((c) => Math.abs(time - c) < 0.72) ||
      beats.some((t) => Math.abs(time - t) < 5)
    )
      continue;
    beats.push(time);
  }
  beats.sort((a, b) => a - b);
  const accent =
    words.find(
      (w) =>
        w.start > hold + 1 &&
        w.start < duration - 2 &&
        cues?.accents.includes(w.word),
    ) ??
    words.find(
      (w) =>
        w.start > hold + 1 &&
        w.start < duration - 2 &&
        /^(\d|first|second|third|step|finally|instead|remember|why|imagine|before|after)/i.test(
          w.word,
        ),
    );
  return {
    hook,
    count: phrase.length,
    hold,
    beats,
    accent: accent?.start ?? beats[0],
  };
}
