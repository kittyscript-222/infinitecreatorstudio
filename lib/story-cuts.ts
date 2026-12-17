import type { Word } from "./edit";

type Boundary = { at: number; merit: number };
type Path = Boundary & { score: number; previous?: Path };

// Compare a whole sequence of cuts. A strong opening can sit well outside
// the nearest 30-second window, but its neighbours still need room to land.
export function storyCuts(fallback: number[], words: Word[]) {
  const duration = fallback.at(-1)!;
  if (words.length < duration * 0.65) return fallback;
  const boundaries: Boundary[] = [];
  for (let i = 1; i < words.length; i++) {
    const before = words[i - 1],
      after = words[i];
    const gap = after.start - before.end;
    if (gap < 0) continue;
    const question = /[?？]["”’')\]]?$/u.test(before.word);
    const sentence = /[.!。！…]["”’')\]]?$/u.test(before.word);
    const hook = /^(why|how|what|watch|try|stop|imagine|here['’]s)\b/i.test(
      after.word,
    );
    const depends =
      /^(because|so|but|instead|then|and|which|until|except|therefore)\b/i.test(
        after.word,
      );
    // Leave a little room after the last syllable without stealing the
    // next word's lead-in. Open near speech after a long silence.
    const at =
      gap > 1.5 ? after.start - 0.15 : before.end + Math.min(0.12, gap / 2);
    const merit =
      (sentence ? 5 : question ? -4 : gap >= 0.45 ? 2 : -2) +
      Math.min(1.5, gap * 2) +
      (hook && (sentence || gap >= 0.45) ? 2 : 0) -
      (depends ? 3 : 0);
    boundaries.push({ at, merit });
  }
  if (!boundaries.some((b) => b.merit > 0)) return fallback;
  let paths: Path[] = [{ at: 0, merit: 0, score: 0 }];
  let cursor = 0;
  const step = duration / (fallback.length - 1);
  for (let i = 1; i < fallback.length; i++) {
    const target = i * step;
    const last = i === fallback.length - 1;
    const choices: Boundary[] = [];
    if (!last) {
      while (cursor < boundaries.length && boundaries[cursor].at < target - 17)
        cursor++;
      for (
        let k = cursor;
        k < boundaries.length && boundaries[k].at <= target + 17;
        k++
      )
        choices.push(boundaries[k]);
      // Bound work for dense transcripts. Always retain the original feasible path.
      const rank = (b: Boundary) => b.merit - Math.abs(b.at - target) * 0.1;
      choices.sort((a, b) => rank(b) - rank(a));
      choices.length = Math.min(32, choices.length);
    }
    choices.push({ at: fallback[i], merit: last ? 0 : -3 });
    const layer: Path[] = [];
    for (const choice of choices) {
      let best: Path | undefined;
      for (const previous of paths) {
        const length = choice.at - previous.at;
        if (length < 15 || length > 59.95) continue;
        const score =
          previous.score +
          choice.merit -
          Math.abs(choice.at - target) * 0.08 -
          0.008 * (length - step) ** 2;
        if (!best || score > best.score) best = { ...choice, previous, score };
      }
      if (best) layer.push(best);
    }
    if (!layer.length) return fallback;
    paths = layer;
  }
  const selected: number[] = [];
  for (let path: Path | undefined = paths[0]; path; path = path.previous)
    selected.push(path.at);
  return selected.reverse();
}
