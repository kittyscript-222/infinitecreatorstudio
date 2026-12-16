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
export function pushIn(progress: number, duration: number, cinema: boolean) {
  if (duration < 1.2) return 1;
  const p = progress * progress * (3 - 2 * progress);
  return cinema ? 1 + 0.07 * p : 1.045 + 0.035 * p;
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
