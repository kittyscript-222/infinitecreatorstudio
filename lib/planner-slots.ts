import { instant, local } from "./calendar";
type Slot = { id: string; scheduledFor: Date | null };
// Match the duration of a Studio calendar reminder. Compare instants, even
// when the two drafts were originally planned in different time zones.
const interval = 15 * 60_000;
export function overlap<T extends Slot>(
  items: T[],
  id: string,
  slot: string,
  zone: string,
) {
  let target: number;
  try {
    target = instant(slot, zone).getTime();
  } catch {
    return;
  }
  const others = items.filter((a) => a.id !== id && a.scheduledFor !== null);
  const conflicts = others.filter(
    (a) => Math.abs(a.scheduledFor!.getTime() - target) < interval,
  );
  if (!conflicts.length) return;
  const taken = others
    .map((a) => a.scheduledFor!.getTime())
    .sort((a, b) => a - b);
  let next = target + interval;
  for (const time of taken) {
    if (time >= next + interval) break;
    if (time > next - interval) next = time + interval;
  }
  // Skip ambiguous wall times during the autumn clock change.
  for (let i = 0; i < 12; i++, next += interval) {
    if (taken.some((t) => Math.abs(t - next) < interval)) continue;
    const value = local(new Date(next), zone);
    try {
      if (instant(value, zone).getTime() === next)
        return { conflicts, suggestion: value };
    } catch {
      continue;
    }
  }
  return { conflicts, suggestion: null };
}
