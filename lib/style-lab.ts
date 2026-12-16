import type { Settings } from "./edit";

const looks = [
  ["Clean editorial", "natural", 1, true, false],
  ["Podcast", "auto", 1, true, false],
  ["Cinema", "cinematic", 1, true, false],
  ["Tutorial", "bright", 1, false, true],
  ["High energy", "auto", 1.08, false, true],
  ["Luxury", "bright", 1, true, false],
  ["Storytelling", "cinematic", 1, false, true],
  ["Documentary", "natural", 1, true, true],
] as const;
export const finishes = looks.map(([name, grade, speed, quiet, highlight]) => ({
  name,
  settings: {
    grade,
    speed,
    highlight,
    editorial: quiet,
    preservePauses: quiet,
    silence: !quiet,
    transition: name === "Cinema" || name === "Luxury" ? "fade" : "cut",
    voiceBalance: true,
  } satisfies Partial<Settings>,
}));

// Luma and large frame changes are proxies for appearance, not source edit decisions.
export function reference(frames: Uint8Array[]) {
  const size = frames[0]?.length;
  if (!size || frames.length < 3 || frames.some((f) => f.length !== size))
    throw new Error("Incomplete sample");
  let changes = 0,
    total = 0;
  frames.forEach((f, i) => {
    let delta = 0;
    for (let j = 0; j < size; j++) {
      total += f[j];
      if (i) delta += Math.abs(f[j] - frames[i - 1][j]);
    }
    if (delta / size > 45) changes++;
  });
  const light = Math.round(total / (frames.length * size));
  const fraction = changes / (frames.length - 1);
  const fast = fraction >= 0.25;
  return {
    light,
    changes,
    intervals: frames.length - 1,
    settings: {
      grade: light < 85 ? "cinematic" : light > 160 ? "bright" : "natural",
      transition: fast ? "cut" : "auto",
      preservePauses: fraction < 0.12,
      speed: fast ? 1.05 : 1,
      silence: fraction >= 0.12,
    } satisfies Partial<Settings>,
  };
}
