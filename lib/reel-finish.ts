import type { Word } from "./edit";

const endOfThought = /[.!?。！？…]["”’')\]]?$/u;
const clause = /[,;:，、–—]["”’')\]]?$/u;
const connector =
  /^(?:a|an|the|to|of|and|or|but|with|in|for|my|your|our|their|this|that|is|are|was|were|i|you|we|they)$/i;

export type Cue = { start: number; end: number; lines: string[] };

// Choose line breaks once for the entire render. The current word never
// changes the position of the surrounding text.
export function phraseCues(
  words: Word[],
  measure: (text: string) => number,
  width: number,
): Cue[] {
  const cues: Cue[] = [];
  for (let first = 0; first < words.length;) {
    const start = words[first].start;
    let best = first,
      score = -Infinity,
      lines = [words[first].word];
    for (let last = first; last < Math.min(first + 9, words.length); last++) {
      const word = words[last],
        next = words[last + 1];
      if (last > first && word.end - start > 3.4) break;
      const phrase = words.slice(first, last + 1).map((w) => w.word);
      const text = phrase.join(" ");
      let rows = [text];
      if (phrase.length > 1 && measure(text) > width) {
        let penalty = Infinity;
        for (let i = 1; i < phrase.length; i++) {
          const a = phrase.slice(0, i).join(" "),
            b = phrase.slice(i).join(" ");
          const x = measure(a),
            y = measure(b);
          if (Math.max(x, y) > width) continue;
          const cost =
            Math.abs(x - y) +
            (connector.test(phrase[i - 1]) ? width * 0.32 : 0) -
            (clause.test(phrase[i - 1]) ? width * 0.2 : 0);
          if (cost < penalty) {
            rows = [a, b];
            penalty = cost;
          }
        }
        if (!Number.isFinite(penalty)) break;
      }
      const stop =
        !next || endOfThought.test(word.word) || next.start - word.end >= 0.38;
      const orphan = next && (!words[last + 2] || endOfThought.test(next.word));
      const value =
        (stop ? 12 : 0) +
        (clause.test(word.word) ? 3 : 0) +
        (connector.test(word.word) ? -3 : 0) -
        (orphan ? 3 : 0) -
        Math.abs(phrase.length - 6) * 0.6;
      if (value > score) {
        score = value;
        best = last;
        lines = rows;
      }
      if (stop) break;
    }
    const end = words[best].end;
    cues.push({
      start,
      end: Math.min(
        words[best + 1]?.start ?? Infinity,
        Math.max(start + 0.65, end + 0.16),
      ),
      lines,
    });
    first = best + 1;
  }
  return cues;
}

// Select a single complete phrase for emphasis. Hold the original framing
// when there is no credible change of thought.
export function emphasis(words: Word[], duration: number) {
  let pick: { start: number; end: number; score: number } | undefined;
  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1],
      start = words[i].start;
    if (start < 2 || duration - start < 3.5) continue;
    const answer = /[?？]["”']?$/.test(prev.word);
    if (!endOfThought.test(prev.word) && start - prev.end < 0.38) continue;
    const turn =
      /^(?:but|instead|because|so|here['’]s|except|until|then|actually|that['’]s)$/i.test(
        words[i].word,
      );
    for (let j = i; j < words.length && words[j].end - start <= 6.5; j++) {
      const word = words[j],
        next = words[j + 1];
      if (next && !endOfThought.test(word.word) && next.start - word.end < 0.38)
        continue;
      const end = next?.start ?? duration;
      if (j - i >= 2 && word.end - start >= 1.3 && end - start <= 7) {
        const score =
          Number(answer) * 4 +
          Number(turn) * 3 +
          Number(
            /[0-9]/.test(
              words
                .slice(i, j + 1)
                .map((w) => w.word)
                .join(" "),
            ),
          ) +
          Number(start - prev.end >= 0.4);
        if (score && (!pick || score > pick.score))
          pick = { start, end: duration - end < 1.5 ? duration : end, score };
      }
      break;
    }
  }
  return pick;
}

// Avoid following hand gestures and small background changes. Motion is
// limited per second so the preview and final export move at the same rate.
export function steadyPosition(current: number, target: number, dt: number) {
  const delta = target - current;
  if (Math.abs(delta) < 0.045) return current;
  const step = Math.min(Math.abs(delta) * (1 - Math.exp(-dt * 3)), 0.32 * dt);
  return current + Math.sign(delta) * step;
}

// Ease music down under dialogue with a fast attack and slower release.
// The user's music level remains the upper bound throughout.
export function mixUnderVoice(
  sound: Float32Array,
  bed: Float32Array,
  level: number,
  rate: number,
) {
  const block = Math.round(rate * 0.02);
  let gain = 1;
  for (let i = 0; i < sound.length; i += block) {
    const last = Math.min(sound.length, i + block);
    let sum = 0;
    for (let j = i; j < last; j++) sum += sound[j] ** 2;
    const target = sum / (last - i) > 0.0004 ? 0.35 : 1;
    const step = ((target - gain) * (target < gain ? 0.6 : 0.04)) / (last - i);
    for (let j = i; j < last; j++) {
      gain += step;
      const music =
        (bed[j] ?? 0) *
        gain *
        level *
        Math.min(1, j / (rate * 0.12), (sound.length - j) / (rate * 0.6));
      const headroom = 1 - Math.abs(sound[j]);
      sound[j] += Math.max(-headroom, Math.min(headroom, music));
    }
  }
}

// Keep the spoken phrase steady while its highlight moves from word to word.
export function highlightGroups(words: Word[]) {
  const groups: { first: number; end: number; until: number }[] = [];
  for (let first = 0; first < words.length;) {
    let end = first + 1;
    while (end < words.length && end - first < 5) {
      const prev = words[end - 1],
        next = words[end];
      if (
        endOfThought.test(prev.word) ||
        next.start - prev.end >= 0.32 ||
        next.end - words[first].start > 2.5 ||
        (end - first >= 3 && clause.test(prev.word))
      )
        break;
      end++;
    }
    if (
      end - first === 5 &&
      words[end] &&
      connector.test(words[end - 1].word) &&
      !endOfThought.test(words[end - 1].word) &&
      words[end].start - words[end - 1].end < 0.32
    )
      end--;
    const until = Math.min(
      words[end - 1].end + 0.12,
      words[end]?.start ?? Infinity,
    );
    for (let i = first; i < end; i++)
      groups.push({
        first,
        end,
        until: Math.min(
          until,
          words[i + 1]?.start ?? Infinity,
          words[i].end + 0.16,
        ),
      });
    first = end;
  }
  return groups;
}
