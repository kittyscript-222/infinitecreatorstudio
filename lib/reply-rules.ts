import { z } from "zod";
import type { offers, rules, leads, messages } from "./db/schema";
import { lint } from "./ai/lint";

export function replyHour(now: Date, timeZone: string) {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
}
export function isStop(s: string) {
  return /\b(stop|unsubscribe|opt\s*out|leave me alone|remove me|do not (?:contact|message)|don['’]t (?:contact|message))\b/i.test(
    s,
  );
}
export const policy = z
  .object({
    enabled: z.boolean(),
    automatic: z.boolean().default(false),
    acknowledge: z.boolean().default(false),
    opens: z.coerce.number().int().min(0).max(23),
    closes: z.coerce.number().int().min(1).max(24),
    zone: z
      .string()
      .trim()
      .max(80)
      .refine((x) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: x });
          return !!x;
        } catch {
          return false;
        }
      }),
    cap: z.coerce.number().int().min(1).max(10),
  })
  .refine((v) => v.opens < v.closes);
export const defaults = {
  enabled: false,
  automatic: false,
  acknowledge: false,
  opens: 9,
  closes: 17,
  zone: "UTC",
  cap: 4,
};
export type RuleOffer = Pick<
  typeof offers.$inferSelect,
  | "name"
  | "id"
  | "details"
  | "keyword"
  | "archived"
  | "price"
  | "currency"
  | "goal"
>;
type Rule = Pick<
  typeof rules.$inferSelect,
  Exclude<keyof typeof defaults, "automatic" | "acknowledge">
>;
export const cleanKeyword = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function matchOffer<T extends RuleOffer>(text: string, products: T[]) {
  const words = " " + cleanKeyword(text) + " ";
  return products.filter(
    (o) =>
      !o.archived &&
      cleanKeyword(o.keyword) &&
      words.includes(" " + cleanKeyword(o.keyword) + " "),
  );
}
export function needsHuman(text: string) {
  return /\b(refunds?|billing dispute|charged twice|chargeback|complaint|lawyer|(?:speak|talk|connect|transfer)(?: me)? (?:with|to) (?:a |an |your )?(?:real )?(?:human|person|manager|agent|representative)|human agent|human please|suicid\w*|self.harm|diagnos\w*|medication)\b/i.test(
    text,
  );
}
export function replyPlan<T extends RuleOffer>(
  input: Pick<typeof messages.$inferSelect, "channel" | "body" | "sent">,
  lead: Pick<
    typeof leads.$inferSelect,
    "turns" | "product" | "stage" | "paused" | "blocked"
  >,
  products: T[],
  rule: Rule,
  now = new Date(),
  hour = replyHour(now, rule.zone),
) {
  const matches = matchOffer(input.body, products);
  const offer = lead.product
    ? products.find((o) => o.id === lead.product && !o.archived)
    : matches.length === 1
      ? matches[0]
      : undefined;
  const comment = input.channel === "Comment";

  let reason = "";
  if (lead.blocked || isStop(input.body)) reason = "Opted out";
  else if (lead.paused || ["Won", "Closed", "Handoff"].includes(lead.stage))
    reason = "Paused for a person";
  else if (needsHuman(input.body))
    reason = "Sensitive request. Hand off to a person.";
  else if (!rule.enabled) reason = "Replies are off in Automations";
  else if (lead.turns >= rule.cap) reason = "Reply limit reached";
  else if (now < input.sent || +now - +input.sent >= 86400000)
    reason = "Outside the 24-hour reply window";
  else if (hour < rule.opens || hour >= rule.closes)
    reason = "Outside reply hours";
  else if (
    matches.length > 1 ||
    (lead.product && matches.length && matches[0].id !== lead.product)
  )
    reason = "Conflicting offer keywords. Hand off to a person.";
  else if (!offer) reason = "Choose an active offer";
  else if (comment && (matches.length !== 1 || matches[0].id !== offer.id))
    reason = "A comment needs one matching offer keyword";
  const goal =
    offer?.goal === "Book a call"
      ? "Would you like to arrange a call?"
      : offer?.goal === "Join list"
        ? "Would you like the signup details?"
        : offer?.goal === "Sell offer"
          ? "Would you like the next steps?"
          : "What would you like to know?";
  const suggestion =
    offer && !reason
      ? `Thanks for asking about ${offer.name}. ${offer.details.slice(0, 400)} The price is ${offer.currency} ${(offer.price / 100).toFixed(2)}. ${goal}`
      : "";
  return {
    offer,
    reason,
    suggestion: lint(suggestion) ? "" : suggestion,
    comment,
  };
}

// A shorter keyword can also make a longer phrase ambiguous.
export function keywordWarning(
  input: string,
  others: { name: string; keyword: string }[],
) {
  if (!input.trim()) return "";
  if (isStop(input))
    return "This phrase opts people out. Choose another keyword.";
  const phrase = cleanKeyword(input);
  if (!phrase)
    return "Include a word or number. Punctuation alone cannot match.";
  const conflict = others.find((o) => {
    const other = cleanKeyword(o.keyword);
    return (
      other &&
      ((" " + phrase + " ").includes(" " + other + " ") ||
        (" " + other + " ").includes(" " + phrase + " "))
    );
  });
  return conflict
    ? "Overlaps with " +
        conflict.name +
        ". Messages matching both need a person."
    : "";
}
