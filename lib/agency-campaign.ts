import { z } from "zod";
import { platform } from "./ai/model";
import { emptyWeek, planWeek, planSchema } from "./week";
const text = (max: number) => z.string().trim().min(1).max(max);
const input = z.object({
  topic: text(100).min(2),
  goal: text(160),
  notes: text(3000),
  channel: z.enum(platform),
  start: z.iso.date().refine((v) => v >= "2000-01-01" && v <= "2099-12-24"),
  count: z.coerce.number().int().min(1).max(7),
});
export function agencyCampaign(raw: unknown) {
  const fields = input.safeParse(raw);
  if (!fields.success) return;
  const { topic, goal, notes, start, channel, count } = fields.data;
  const week = planWeek(start, topic, "", channel, false);
  const examples = notes
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const cards = Array.from({ length: count }, (_, i) => {
    const date = week[Math.floor((i * 7) / count)].date;
    const { brief, ...card } = week[i];

    return {
      ...card,
      date,
      brief: [brief, goal, examples[i % examples.length].slice(0, 500)].join(
        "\n",
      ),
    };
  });
  return {
    name: topic,
    goal,
    plan: planSchema.parse({ ...emptyWeek, topic, cards }),
  };
}
