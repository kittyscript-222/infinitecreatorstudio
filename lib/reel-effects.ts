import type { Word } from "./edit";

export const effects = [
  "Soft mix",
  "Soft pop",
  "Click",
  "Airy whoosh",
] as const;
export type Effect = (typeof effects)[number];
type Sound = Exclude<Effect, "Soft mix">;
type Clip = {
  source: number;
  at: number;
  start: number;
  length: number;
  beat: number;
};
type Cue = { at: number; sound: Sound };

// Short, non-musical transients. A fixed noise seed keeps audition, preview
// and export identical. Leave headroom and fade both ends, even at a trim.
function layer(pcm: Float32Array, rate: number, cue: Cue, level: number) {
  const air = cue.sound === "Airy whoosh",
    pop = cue.sound === "Soft pop";
  const start = Math.round((cue.at - (air ? 0.15 : 0)) * rate);
  const length = Math.round(rate * (air ? 0.34 : pop ? 0.102 : 0.052));
  let seed = 7927,
    low = 0,
    high = 0;
  for (let j = Math.max(0, -start); j < length && start + j < pcm.length; j++) {
    const t = j / rate,
      f = j / length;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    low += (noise - low) * 0.043;
    high += (noise - high) * (0.12 + 0.17 * f);
    let sample = 0;
    if (air) sample = (high - low) * Math.sin(Math.PI * f) ** 2 * 0.36;
    else if (pop) {
      const phase = 2 * Math.PI * (740 * t - 8.8 * (1 - Math.exp(-t * 52)));
      sample = Math.sin(phase) * Math.exp(-43 * t) * 0.38;
    } else {
      const tap = (time: number) =>
        time < 0
          ? 0
          : Math.exp(-275 * time) *
            (0.48 * noise + 0.52 * Math.sin(2 * Math.PI * 1720 * time));
      sample = (tap(t) + 0.4 * tap(t - 0.013)) * 0.34;
    }
    const k = start + j;
    const fade = Math.min(
      1,
      j / (rate * 0.002),
      (length - 1 - j) / (rate * 0.006),
      k / (rate * 0.003),
      (pcm.length - 1 - k) / (rate * 0.006),
    );
    pcm[k] += sample * fade * level * (1 - Math.abs(pcm[k]));
  }
}

export function effectCues(clips: Clip[], starts: number[], effect: Effect) {
  const candidates: Cue[] = [];
  for (let i = 1; i < clips.length; i++) {
    const prev = clips[i - 1],
      next = clips[i];
    if (
      prev.source === next.source &&
      prev.beat === next.beat &&
      Math.abs(prev.start + prev.length - next.start) < 0.001
    )
      continue;
    candidates.push({
      at: next.at,
      sound: effect === "Soft mix" ? "Airy whoosh" : effect,
    });
  }
  if (effect !== "Airy whoosh") {
    let count = 0;
    for (const start of starts) {
      if (candidates.some((c) => Math.abs(c.at - start) < 0.75)) continue;
      candidates.push({
        at: start,
        sound:
          effect === "Soft mix" ? (count++ % 2 ? "Click" : "Soft pop") : effect,
      });
    }
  }
  const cues: Cue[] = [];
  for (const c of candidates.sort((a, b) => a.at - b.at)) {
    if (c.at - (cues.at(-1)?.at ?? -Infinity) >= 0.75) cues.push(c);
  }
  return cues;
}

export function mixEffects(
  pcm: Float32Array,
  rate: number,
  cues: Cue[],
  volume: number,
  words: Word[],
) {
  if (volume <= 0) return;
  for (const cue of cues) {
    const at = Math.round(cue.at * rate);
    if (at < 0 || at >= pcm.length) continue;
    const active = words.some(
      (w) => w.start < cue.at + 0.2 && w.end > cue.at - 0.16,
    );
    layer(pcm, rate, cue, (active ? 0.52 : 1) * Math.min(1, volume / 100));
  }
}

export function audition(effect: Effect, volume: number, rate: number) {
  const samples = new Float32Array(
    Math.ceil(rate * (effect === "Soft mix" ? 1.65 : 0.55)),
  );
  const sounds: Sound[] =
    effect === "Soft mix" ? ["Soft pop", "Click", "Airy whoosh"] : [effect];
  mixEffects(
    samples,
    rate,
    sounds.map((sound, i) => ({ sound, at: 0.18 + i * 0.55 })),
    volume,
    [],
  );
  return samples;
}
