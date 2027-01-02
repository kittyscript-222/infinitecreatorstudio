import { z } from "zod";

const target = z.number().int().min(1).max(999).optional();
export const postingGoals = z.strictObject({ daily: target, weekly: target });
export type PostingGoals = z.infer<typeof postingGoals>;
export function parseGoals(form: FormData) {
  const field = (key: string) => {
    const v = form.get(key);
    if (v === "") return undefined;
    return typeof v === "string" && /^\d{1,3}$/.test(v) ? Number(v) : NaN;
  };
  return postingGoals.parse({ daily: field("daily"), weekly: field("weekly") });
}

export function postingProgress(
  now: Date,
  zone: string,
  published: Date[],
  planned: Date[],
) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  // Use local calendar days, so a clock change never adds or removes a day.
  function day(d: Date) {
    const parts = fmt.formatToParts(d);
    const get = (name: string) =>
      Number(parts.find((p) => p.type === name)?.value);
    return Date.UTC(get("year"), get("month") - 1, get("day")) / 86400000;
  }
  const today = day(now);
  const monday = today - ((new Date(today * 86400000).getUTCDay() + 6) % 7);
  const done = published.filter((d) => d <= now).map(day);
  const pending = planned.filter((d) => d > now).map(day);
  function count(from: number, to: number) {
    const within = (n: number) => n >= from && n < to;
    return {
      published: done.filter(within).length,
      scheduled: pending.filter(within).length,
    };
  }
  return { daily: count(today, today + 1), weekly: count(monday, monday + 7) };
}
export function encouragement(
  target: number,
  { published, scheduled }: { published: number; scheduled: number },
  period: string,
) {
  const left = target - published;
  if (left <= 0)
    return (
      "Goal reached " +
      period +
      "! You’ve published " +
      published +
      " " +
      (published === 1 ? "post" : "posts") +
      "."
    );
  if (scheduled >= left)
    return (
      "You’ve planned enough for " +
      period +
      ". Check the calendar to make sure everything goes live."
    );
  const gap = left - scheduled;
  return (
    "Plan " +
    gap +
    (published + scheduled ? " more" : "") +
    " " +
    (gap === 1 ? "post" : "posts") +
    " for " +
    period +
    " to cover your goal."
  );
}
