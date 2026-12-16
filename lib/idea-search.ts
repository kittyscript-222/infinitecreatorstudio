// Explicit concept groups keep related-term search deterministic and private.
const concepts = [
  [
    "price",
    "pricing",
    "prices",
    "cost",
    "expensive",
    "budget",
    "afford",
    "money",
  ],
  [
    "objection",
    "objections",
    "hesitation",
    "concern",
    "doubt",
    "resistance",
    "excuse",
  ],
  ["trust", "credibility", "reviews", "testimonial", "proof", "testimonials"],
  ["sales", "sale", "selling", "sell", "conversion", "conversions", "close"],
  ["anxiety", "stress", "anxious", "overwhelm", "burnout", "worry"],
  ["customer", "customers", "client", "clients", "buyer", "buyers"],
  ["reach", "growth", "audience", "grow", "followers", "views"],
  ["retention", "hook", "opening", "attention", "hooks"],
  ["planning", "schedule", "calendar", "planner", "scheduling"],
  ["video", "videos", "reels", "reel", "shorts", "footage"],
  ["sleep", "insomnia", "rest", "bedtime"],
];
const ignored = new Set(
  "a an the i me my we how to on about ideas idea for find show handling overcoming deal with posts of and that what why".split(
    " ",
  ),
);
export function relatedTerms(q: string) {
  const tokens = q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const groups = tokens
    .filter((w) => !ignored.has(w))
    .map((w) => concepts.find((g) => g.includes(w)) ?? [w]);
  return [...new Map(groups.map((g) => [g[0], g])).values()].slice(0, 8);
}
