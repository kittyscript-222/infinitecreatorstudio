import { z } from "zod";
import { Temporal } from "@js-temporal/polyfill";
import { platform, intents } from "./ai/model";
import { rate } from "./calendar";

export type Post = {
  id: string;
  title: string;
  platform: string;
  format: string;
  published: Date;
  reach: number;
  likes: number;
  shares: number;
  saves: number;
  comments: number;
};
export type Receipt = {
  origin?: string | null;
  id: string;
  label: string;
  currency: string;
  amount: number;
  paid: Date;
};
export function attribution(
  posts: Post[],
  orders: Receipt[],
  links: Record<string, string>,
) {
  const totals = new Map<
    string,
    { post: Post | undefined; currency: string; amount: number; count: number }
  >();
  const seen = new Set<string>();
  for (const order of orders) {
    if (seen.has(order.id)) continue;
    seen.add(order.id);
    const post = posts.find(
      (p) =>
        p.id === (order.origin ?? links[order.id]) && p.published <= order.paid,
    );
    const key = (post?.id || "unknown") + ":" + order.currency;
    const group = totals.get(key) ?? {
      post,
      currency: order.currency,
      amount: 0,
      count: 0,
    };
    group.amount += order.amount;
    group.count++;
    totals.set(key, group);
  }
  return [...totals.values()];
}

export function compare(a: Post, b: Post) {
  if (
    a.id === b.id ||
    a.platform !== b.platform ||
    a.format !== b.format ||
    Math.min(a.reach, b.reach) <= 0
  )
    return;
  return {
    difference: rate(a) - rate(b),
    saves: 100 * (a.saves / a.reach - b.saves / b.reach),
  };
}

export const cardSchema = z.object({
  angle: z.number().int().min(0).max(29).optional(),
  avatarId: z.uuid().nullable().optional(),
  date: z.iso.date(),
  brief: z.string().max(900),
  kind: z.enum(["reel", "carousel"]),
  platform: z.enum(platform),
  intent: z.enum(intents),
  mode: z.enum(["Story", "List", "Teach"]),
  result: z.uuid().optional(),
  key: z.uuid().optional(),
  paid: z.boolean().optional(),
  filmed: z.boolean().default(false),
});
export type Card = z.infer<typeof cardSchema>;
export const planSchema = z.object({
  avatarId: z.uuid().nullable().optional(),
  voice: z.string().max(450),
  topic: z.string().max(150),
  offer: z.string().max(64),
  cards: z.array(cardSchema).max(30),
});
export type Week = z.infer<typeof planSchema>;
export const emptyWeek: Week = { voice: "", topic: "", offer: "", cards: [] };

export function planWeek(
  start: string,
  topic: string,
  source: string,
  target: Card["platform"],
  sell: boolean,
): Card[] {
  const day = Temporal.PlainDate.from(z.iso.date().parse(start));
  let lines = source
    .split(/\n+|(?<=[.?!])\s+/u)
    .map((x) => x.trim())
    .filter(Boolean);
  // Speech models often return a continuous paragraph without punctuation.
  if (lines.length < 7) {
    const words = source.trim().split(/\s+/);
    if (words.length >= 49)
      lines = Array.from({ length: 7 }, (_, i) =>
        words
          .slice(
            Math.floor((words.length * i) / 7),
            Math.floor((words.length * (i + 1)) / 7),
          )
          .join(" "),
      );
  }
  const focus = topic.trim().slice(0, 150);
  if (focus.length < 2) throw Error("Choose a topic.");
  const prompts = [
    "Show the first step a beginner can try today.",
    "Break the process into a checklist with a worked example.",
    "Tell the story behind a decision you changed.",
    "Answer the question people ask before getting started.",
    "Demonstrate a common mistake and show the correction.",
    "Compare two approaches and explain who each suits.",
    sell
      ? "Explain who the offer helps and invite one next step."
      : "Recap the week and ask what to cover next.",
  ];
  return prompts.map((prompt, i) => {
    const sample = lines.length
      ? lines[Math.floor((i * lines.length) / 7)].slice(0, 590)
      : "";
    return {
      date: day.add({ days: i }).toString(),
      brief: [focus, prompt, sample].filter(Boolean).join("\n"),
      platform: target,
      kind: i % 2 ? "carousel" : "reel",
      mode: i === 2 ? "Story" : i % 2 ? "List" : "Teach",
      intent: i === 6 && sell ? "Sell" : i === 2 || i === 5 ? "Brand" : "Grow",
      filmed: false,
    };
  });
}

export function packageText(lines: string[], caption: string) {
  const [hook, ...rest] = lines;
  return [
    ["Instagram", caption],
    ["TikTok", [hook, rest.at(-1)].join("\n")],
    ["YouTube Shorts", hook.slice(0, 100) + "\n\n" + caption],
    ["LinkedIn", lines.join("\n\n")],
    [
      "Threads",
      lines
        .map((line, i) => i + 1 + "/" + lines.length + " " + line)
        .join("\n\n"),
    ],
    ["Email", "Subject: " + hook + "\n\n" + rest.join("\n\n")],
    [
      "Stories",
      lines.map((line, i) => "Frame " + (i + 1) + " · " + line).join("\n"),
    ],
  ].map(([name, text]) => ({ name, text }));
}

// Export reminders only. Calendar files never include transcripts, customer data or voice notes.
export function reviewCalendar(cards: Card[], now: Date, uid: string) {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
  const events = cards.flatMap((value, i) => {
    const card = cardSchema.parse(value);
    const day = Temporal.PlainDate.from(card.date);
    return [
      "BEGIN:VEVENT",
      "UID:" + z.uuid().parse(uid) + "-" + i + "@infinitecreatorstudio.io",
      "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + day.toString().replaceAll("-", ""),
      "DTEND;VALUE=DATE:" + day.add({ days: 1 }).toString().replaceAll("-", ""),
      "SUMMARY:Review " + card.platform + " " + card.kind + " - " + card.intent,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ];
  });
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Infinite Creator Studio//Weekly reviews//EN",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export function voiceGuide(posts: Post[]) {
  const examples = posts.filter((p) => p.title.trim()).slice(0, 3);
  if (!examples.length) return "";
  const words = examples.map((p) => p.title.trim().split(/\s+/).length);
  const average = Math.round(
    words.reduce((n, v) => n + v, 0) / examples.length,
  );
  return (
    "Aim for openings around " +
    average +
    " words. Match the rhythm of these examples without reusing their wording.\n" +
    examples.map((p) => p.title.trim().slice(0, 100)).join("\n")
  ).slice(0, 450);
}

export function transcriptText(name: string, text: string) {
  if (text.includes("\0")) throw Error("Binary file");
  if (/\.(srt|vtt)$/i.test(name)) {
    text = text
      .replace(/\r\n?/g, "\n")
      .split(/\n\s*\n/)
      .flatMap((block) => {
        const lines = block.split("\n");
        const index = lines.findIndex((line) => line.includes("-->"));
        return index < 0
          ? []
          : [
              lines
                .slice(index + 1)
                .join(" ")
                .replace(/<[^>]*>/g, "")
                .trim(),
            ];
      })
      .join("\n");
  }
  if (!text.trim() || text.length > 50000) throw Error("Invalid transcript");
  return text;
}
