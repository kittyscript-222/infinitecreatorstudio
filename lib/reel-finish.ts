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
  // Plan the entire sentence before committing to a break. Greedily
  // filling two lines can leave the final word visible for only one frame.
  const plan: { last: number; cost: number; lines: string[] }[] = [];
  const widths = new Map<string, number>();
  function size(text: string) {
    const known = widths.get(text);
    if (known !== undefined) return known;
    const value = measure(text);
    widths.set(text, value);
    return value;
  }
  for (let first = words.length - 1; first >= 0; first--) {
    const start = words[first].start;
    let best = { last: first, cost: Infinity, lines: [words[first].word] };
    const phrase: string[] = [];
    for (let last = first; last < Math.min(words.length, first + 9); last++) {
      const word = words[last],
        next = words[last + 1];
      if (last > first && word.end - start > 3.4) break;
      phrase.push(word.word);
      const text = phrase.join(" ");
      let lines = [text],
        layoutCost = 0;
      if (phrase.length > 1 && size(text) > width) {
        layoutCost = Infinity;
        for (let split = 1; split < phrase.length; split++) {
          const a = phrase.slice(0, split).join(" "),
            b = phrase.slice(split).join(" ");
          const x = size(a),
            y = size(b);
          if (Math.max(x, y) > width) continue;
          const cost =
            (2 * Math.abs(x - y)) / Math.max(1, width) +
            (connector.test(phrase[split - 1]) ? 1.5 : 0) -
            (clause.test(phrase[split - 1]) ? 0.5 : 0);
          if (cost < layoutCost) {
            lines = [a, b];
            layoutCost = cost;
          }
        }
        if (!Number.isFinite(layoutCost)) break;
      }
      const stop =
        !next || endOfThought.test(word.word) || next.start - word.end >= 0.38;
      const seconds = next
        ? Math.min(next.start, word.end + 0.2) - start
        : word.end + 0.2 - start;
      const cost =
        (plan[last + 1]?.cost ?? 0) +
        2.5 +
        layoutCost +
        (phrase.length === 1 ? 6 : 0) +
        Math.max(0, 0.8 - seconds) * 8 +
        Math.max(0, text.length - 19 * seconds) * 0.12 +
        Math.abs(phrase.length - 5) * 0.36 +
        (!stop && connector.test(word.word) ? 4 : 0) -
        (!stop && clause.test(word.word) ? 1.6 : 0);
      if (cost < best.cost) best = { last, cost, lines };
      if (stop) break;
    }
    plan[first] = best;
  }
  const cues: Cue[] = [];
  for (let first = 0; first < words.length;) {
    const { last, lines } = plan[first];
    const start = words[first].start,
      end = words[last].end,
      next = words[last + 1]?.start;
    const hold = Math.max(start + 0.7, end + 0.18);
    // No one-frame flash of bare video between neighbouring phrases.
    cues.push({
      start,
      end:
        next === undefined
          ? hold
          : next - end < 0.38
            ? next
            : Math.min(hold, next),
      lines,
    });
    first = last + 1;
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
  const block = Math.max(1, Math.round(rate * 0.02));
  const speech = new Uint8Array(Math.ceil(sound.length / block));
  for (let f = 0; f < speech.length; f++) {
    const start = f * block,
      last = Math.min(start + block, sound.length);
    let sum = 0;
    for (let j = start; j < last; j++) sum += sound[j] ** 2;
    if (sum / (last - start) > 0.0004) {
      // Begin lowering the bed 80 ms ahead of the first consonant.
      // Hold through breaths so it doesn't surge between syllables.
      speech.fill(1, Math.max(0, f - 4), f + 10);
    }
  }
  let gain = 1;
  for (let i = 0; i < sound.length; i += block) {
    const last = Math.min(sound.length, i + block);
    const target = speech[i / block] ? 0.35 : 1;
    const step = ((target - gain) * (target < gain ? 0.55 : 0.07)) / (last - i);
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
