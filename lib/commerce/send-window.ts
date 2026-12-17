import { instant, local } from "../calendar";

export const dayMs = 86_400_000;
export function inWindow(time: number, now: number) {
  return time >= now + 60_000 && time <= now + 90 * dayMs;
}
export function reviewSchedule(
  date: string,
  zone: string,
  days: number[],
  booked: number[],
  now: number,
) {
  try {
    const start = +instant(date, zone);
    const slots = days.map((day) => {
      const time = start + day * dayMs;
      const conflict = booked.find((other) => Math.abs(other - time) <= dayMs);
      const show = (at: number) => local(new Date(at), zone).replace("T", " ");
      return {
        day,
        at: show(time),
        problem: !inWindow(time, now)
          ? "Choose a time between one minute and 90 days from now."
          : conflict !== undefined
            ? "Allow more than 24 hours from the send at " +
              show(conflict) +
              "."
            : "",
      };
    });
    return { slots, error: "" };
  } catch {
    return {
      slots: [],
      error:
        "Check the time zone and choose a local time that occurs exactly once.",
    };
  }
}
