import { Temporal } from "@js-temporal/polyfill";
export function instant(date: string, zone: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(date) || zone.length > 80)
    throw Error("Invalid time");
  return new Date(
    Temporal.PlainDateTime.from(date).toZonedDateTime(zone, {
      disambiguation: "reject",
    }).epochMilliseconds,
  );
}
export function local(date: Date, zone: string) {
  return Temporal.Instant.fromEpochMilliseconds(date.getTime())
    .toZonedDateTimeISO(zone)
    .toPlainDateTime()
    .toString({ smallestUnit: "minute" });
}
type Stats = {
  reach: number;
  likes: number;
  saves: number;
  comments: number;
  shares: number;
  published: Date;
  platform: string;
};
export const rate = (s: Stats) =>
  (100 * (s.likes + s.saves + s.comments + s.shares)) / s.reach;
export function peak(rows: Stats[], zone: string, platform: string) {
  const samples = rows.filter((x) => x.platform === platform && x.reach > 0);
  if (samples.length < 8) return;
  const hours = new Map<string, number[]>();
  for (const row of samples) {
    const hour = local(row.published, zone).slice(11, 13) + ":00";
    hours.set(hour, [...(hours.get(hour) || []), rate(row)]);
  }
  const mean = (a: number[]) => a.reduce((n, v) => n + v, 0) / a.length;
  return [...hours]
    .filter(([, v]) => v.length >= 2)
    .sort((a, b) => mean(b[1]) - mean(a[1]))[0]?.[0];
}
