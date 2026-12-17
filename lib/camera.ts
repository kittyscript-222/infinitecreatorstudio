// Track in normalized crop coordinates so export and preview share one path.
export function pan(current: number, aim: number, seconds: number) {
  const gap = aim - current;
  if (Math.abs(gap) < 0.015) return current;
  return (
    current +
    Math.sign(gap) *
      Math.min(0.65 * seconds, Math.abs(gap) * (1 - Math.exp(-seconds * 6)))
  );
}
// Preserve detail in already bright shots and avoid crushing dark footage.
export function filmGrade(light: number) {
  const lift = Math.max(0.96, Math.min(1.12, 1 + (light - 1) * 1.4));
  const contrast = light > 1.03 ? 1.035 : 1.085;
  return (
    "brightness(" +
    lift +
    ") contrast(" +
    contrast +
    ") saturate(0.91) sepia(0.055)"
  );
}

// Treat fragments from the same take and beat as one camera move, even
// when dialogue cleanup has split that beat into several timeline clips.
type ShotWindow = {
  source: number;
  beat: number;
  at: number;
  until: number;
  start: number;
  length: number;
};
export function cameraMoves(clips: ShotWindow[]) {
  const result: { from: number; to: number; returnWide: boolean }[] = [];
  for (let i = 0; i < clips.length;) {
    const first = clips[i];
    let j = i + 1;
    while (
      j < clips.length &&
      clips[j].beat === first.beat &&
      clips[j].source === first.source &&
      clips[j].start >= clips[j - 1].start + clips[j - 1].length - 0.001
    )
      j++;
    const move = {
      from: first.at,
      to: clips[j - 1].until,
      returnWide: clips[j]?.source === first.source,
    };
    for (; i < j; i++) result.push(move);
  }
  return result;
}

export function pushIn(
  progress: number,
  duration: number,
  cinema: boolean,
  returnWide = false,
) {
  if (duration < 1.2) return 1;
  const ease = (seconds: number, window: number) => {
    const t = Math.min(1, Math.max(0, seconds / window));
    return t * t * t * (10 + t * (-15 + 6 * t));
  };
  const approach = ease(
    progress * duration,
    Math.min(duration * 0.4, cinema ? 1.8 : 0.85),
  );
  const release = returnWide
    ? ease(
        (1 - progress) * duration,
        Math.min(duration * 0.35, cinema ? 1.2 : 0.65),
      )
    : 1;
  return 1 + (cinema ? 0.07 : 0.08) * approach * release;
}
