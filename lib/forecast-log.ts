import { z } from "zod";
import { goals, type Goal } from "./post-forecast";
export const forecastLog = z
  .array(
    z.object({
      piece: z.uuid(),
      at: z.iso.datetime(),
      opening: z.string().length(64),
      network: z.string().max(20),
      format: z.string().max(20),
      window: z.string().max(12),
      rates: z.record(z.enum(goals), z.number().nonnegative()),
      reach: z.number().nonnegative(),
    }),
  )
  .max(75);
export type SavedForecast = z.infer<typeof forecastLog>[number];
export type Actual = {
  published: number;
  opening: string;
  reach: number;
  rates: Record<Goal, number>;
};
const median = (a: number[]) => {
  const s = a.slice().sort((x, y) => x - y);
  return (s[Math.floor(s.length / 2)] + s[Math.floor((s.length - 1) / 2)]) / 2;
};
export function reconcileForecasts(log: SavedForecast[], rows: Actual[]) {
  const pairs = log
    .flatMap((p) => {
      const candidates = rows.filter(
        (row) =>
          row.opening === p.opening &&
          row.published > Date.parse(p.at) &&
          row.published - Date.parse(p.at) <= 30 * 86400000,
      );
      return candidates.length === 1 &&
        log.filter((l) => l.opening === p.opening).length === 1
        ? [{ prediction: p, actual: candidates[0] }]
        : [];
    })
    .sort((a, b) => a.actual.published - b.actual.published);
  const metrics = [...goals, "reach"] as const;
  return {
    count: pairs.length,
    tracked: log.length,
    comparisons: Object.fromEntries(
      metrics.map((metric) => {
        const errors = pairs.map(({ prediction: p, actual: a }) => {
          const estimate = metric === "reach" ? p.reach : p.rates[metric],
            actual = metric === "reach" ? a.reach : a.rates[metric];
          return { estimate, actual, residual: actual - estimate };
        });
        const mean = (x: number[]) =>
          x.reduce((sum, n) => sum + n, 0) / Math.max(1, x.length);
        const training = errors.slice(0, Math.floor(errors.length / 2)),
          validation = errors.slice(training.length);
        const offset = training.length
          ? median(training.map((e) => e.residual))
          : 0;
        const mae = mean(errors.map((e) => Math.abs(e.residual)));
        const passed =
          errors.length >= 8 &&
          pairs[training.length - 1].actual.published <
            pairs[training.length].actual.published &&
          mean(validation.map((e) => Math.abs(e.residual - offset))) <
            0.9 * mean(validation.map((e) => Math.abs(e.residual)));
        return [
          metric,
          { mae, offset: passed ? offset : 0, last: errors.at(-1) },
        ];
      }),
    ) as Record<
      Goal | "reach",
      {
        mae: number;
        offset: number;
        last?: { estimate: number; actual: number };
      }
    >,
  };
}
