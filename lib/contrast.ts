// Keep exploratory comparisons visible. Only recommend a change when the
// median gap survives losing the best result and the weakest comparison.
type Reading = { at: number; value: number };
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return (
    (sorted[Math.floor(sorted.length / 2)] +
      sorted[Math.floor((sorted.length - 1) / 2)]) /
    2
  );
};
export function compareRates(a: Reading[], b: Reading[]) {
  const values = (rows: Reading[]) =>
    rows.map((p) => p.value).sort((x, y) => x - y);
  const yes = values(a),
    no = values(b);
  const include = median(yes) > median(no);
  const [high, low] = include ? [yes, no] : [no, yes];
  const floor = median(high.slice(0, -1)) - median(low.slice(1));
  const summary = {
    include,
    high: median(high),
    low: median(low),
    n: high.length,
    m: low.length,
    floor,
  };
  if (Math.min(a.length, b.length) < 4)
    return { ...summary, status: "early" as const };
  if (floor < 0.05) return { ...summary, status: "uncertain" as const };
  // Compare both groups across the same calendar boundary. Never split
  // simultaneous posts arbitrarily, or treat absent recent data as zero.
  const times = [...a, ...b].map((p) => p.at).sort((x, y) => x - y);
  const boundary = times[Math.floor(times.length * 0.6)];
  const before = (rows: Reading[]) => rows.filter((p) => p.at < boundary);
  const after = (rows: Reading[]) => rows.filter((p) => p.at >= boundary);
  const older = [before(a), before(b)],
    newer = [after(a), after(b)];
  if (older.every((g) => g.length >= 3) && newer.every((g) => g.length >= 3)) {
    const gap = ([x, y]: Reading[][]) =>
      (median(values(x)) - median(values(y))) * (include ? 1 : -1);
    if (gap(older) < 0.05 || gap(newer) < 0.05)
      return { ...summary, status: "mixed" as const };
    return { ...summary, status: "repeated" as const };
  }
  if (
    Math.min(a.length, b.length) >= 6 &&
    times[0] !== boundary &&
    newer.some((g) => g.length === 0)
  )
    return { ...summary, status: "separated" as const };
  return { ...summary, status: "test" as const };
}
