import { z } from "zod";
import { intents, platform } from "./ai/model";
import { postOrder } from "./performance-view";
export const reportSize = 200;
export const periods = [7, 30, 90];
export type ReportParams = Partial<
  Record<
    | "q"
    | "channel"
    | "goal"
    | "from"
    | "to"
    | "batch"
    | "sort"
    | "format"
    | "days",
    string
  >
>;
export function reportQuery(params: ReportParams, now = Date.now()) {
  const date = (s?: string) => z.iso.date().safeParse(s).data ?? "";
  const from = date(params.from),
    to = date(params.to);
  const invalidDates = !!(
    (params.from && !from) ||
    (params.to && !to) ||
    (from && to && from > to)
  );
  const days =
    from || to ? 0 : (periods.find((d) => String(d) === params.days) ?? 0);
  const batch = Number(params.batch);
  return {
    q: typeof params.q === "string" ? params.q.trim().slice(0, 120) : "",
    channel: platform.find((p) => p === params.channel) ?? "",
    goal: intents.find((i) => i === params.goal) ?? "",
    format: typeof params.format === "string" ? params.format.slice(0, 60) : "",
    sort: postOrder(params.sort),
    batch: Number.isSafeInteger(batch) && batch > 0 ? batch : 1,
    from,
    to,
    days,
    invalidDates,
    start: days
      ? new Date(now - days * 86400000)
      : from
        ? new Date(from)
        : undefined,
    end: to ? new Date(Date.parse(to) + 86400000) : undefined,
  };
}
