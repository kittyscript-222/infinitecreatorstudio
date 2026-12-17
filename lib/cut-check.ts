import type { Word } from "./edit";
import { contrast } from "./design";

export type Check = { at: number; message: string };
export type CutReport = {
  issues: Check[];
  cover: number;
  words: number;
  cuts: number;
  peak: number | null;
};
export function readableInk(paper: string, preferred: string) {
  if (contrast([paper, preferred]) >= 4.5) return preferred;
  return contrast([paper, "#ffffff"]) >= 4.5 ? "#ffffff" : "#000000";
}

// Use output seconds throughout. Source timecodes drift after speed changes,
// silence removal and manual cuts.
export function cutCheck(
  sound: Float32Array,
  rate: number,
  words: Word[],
  clips: {
    at: number;
    until: number;
    source: number;
    start: number;
    length: number;
  }[],
): CutReport {
  const duration = sound.length / rate;
  const issues: Check[] = [];
  let peak = 0,
    hot = 0;
  for (let i = 0; i < sound.length; i++) {
    const sample = Math.abs(sound[i]);
    if (sample > peak) {
      peak = sample;
      hot = i;
    }
  }
  if (peak < 0.001)
    issues.push({
      at: 0,
      message: "Almost silent. Check that the intended audio track is present.",
    });
  else if (peak >= 0.999)
    issues.push({
      at: hot / rate,
      message:
        "Audio reaches the ceiling. Listen for distortion or reduce music volume.",
    });
  else if (peak < 0.06)
    issues.push({
      at: hot / rate,
      message:
        "Low audio level. Check playback volume or enable voice balance.",
    });
  const first = words[0];
  if (first?.start > 1.5)
    issues.push({
      at: 0,
      message:
        "First caption starts at " +
        first.start.toFixed(1) +
        "s. Check the lead-in.",
    });
  const rush = words.find(
    (w, i) => words[i + 7] && words[i + 7].end - w.start < 2,
  );
  if (rush)
    issues.push({
      at: rush.start,
      message:
        "Eight words in under two seconds. Check readability at this speed.",
    });
  const last = words.at(-1);
  if (
    last &&
    duration - last.end < 0.08 &&
    !/[.!?。！？…]["'’”)]?$/.test(last.word)
  )
    issues.push({
      at: Math.max(0, duration - 1.5),
      message:
        "Speech runs into the last frame. Check the ending before sharing.",
    });
  const changes = clips.filter(
    (c, i) =>
      !i ||
      c.source !== clips[i - 1].source ||
      Math.abs(c.start - clips[i - 1].start - clips[i - 1].length) > 0.001,
  );
  const flash = changes.find(
    (c, i) => (changes[i + 1]?.at ?? duration) - c.at < 0.23,
  );
  if (flash && changes.length > 1)
    issues.push({
      at: flash.at,
      message: "Very short shot. Check for a flash between cuts.",
    });
  return {
    issues,
    cover: Math.min(duration / 2, 0.6),
    words: words.length,
    cuts: Math.max(0, changes.length - 1),
    peak: peak ? Math.round(200 * Math.log10(peak)) / 10 : null,
  };
}

// Measure whole scenes at the tracking cadence. Ignore an isolated black
// frame, and favor well-exposed, detailed stills away from transitions.
export function sceneReview(report: CutReport) {
  let best = -Infinity,
    dark: number | undefined,
    bright: number | undefined,
    flagged = false;
  return (
    at: number,
    sinceCut: number,
    light: number,
    detail: number,
    motion: number,
  ) => {
    const score =
      Math.min(35, detail) -
      Math.abs(light - 122) * 0.17 -
      Math.min(motion, 100) * 0.35 -
      Math.min(6, at * 0.18);
    if (sinceCut >= 0.25 && score > best) {
      best = score;
      report.cover = at;
    }
    if (flagged) return;
    dark = light < 12 ? (dark ?? at) : undefined;
    bright = light > 246 ? (bright ?? at) : undefined;
    const since = dark ?? bright;
    if (since !== undefined && at - since >= 0.6) {
      report.issues.push({
        at: since,
        message:
          dark !== undefined
            ? "Near-black footage for over half a second. Check the transition."
            : "Near-white footage for over half a second. Check exposure.",
      });
      flagged = true;
    }
  };
}
