import type { Post } from "./week";
import type { Brain, Outcomes, Watch } from "./intelligence";
import { rate } from "./calendar";

type Goal = Brain["goal"];
const day = 86400000;
const tokenize = (text: string) =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const stop = new Set(
  "the and this that these there your you with how for what from when was are have they why about into our can will their has but one not".split(
    " ",
  ),
);
function terms(text: string) {
  return new Set(tokenize(text).filter((w) => w.length >= 3 && !stop.has(w)));
}
export function affinity(a: string, b: string) {
  const x = terms(a),
    y = terms(b);
  const common = [...x].filter((w) => y.has(w));
  return {
    common,
    score: common.length / Math.max(1, x.size + y.size - common.length),
  };
}
const traits = [
  { name: "question", test: (s: string) => /[?？]/.test(s) },
  { name: "specific number", test: (s: string) => /\p{N}/u.test(s) },
  {
    name: "first-person opening",
    test: (s: string) => /^(i|my|we|our)\b/i.test(s.trim()),
  },
  { name: "short opening", test: (s: string) => tokenize(s).length <= 8 },
  {
    name: "contrast",
    test: (s: string) =>
      /\b(instead|but|until|versus|vs|rather|yet)\b/i.test(s),
  },
];
const median = (values: number[]) => {
  const list = values.slice().sort((a, b) => a - b);
  return (
    (list[Math.floor(list.length / 2)] +
      list[Math.floor((list.length - 1) / 2)]) /
    2
  );
};
export const metric = (p: Post, goal: Goal) =>
  goal === "Engagement"
    ? rate(p)
    : (100 * (goal === "Shares" ? p.shares : p.saves)) / p.reach;
function eligible(p: Post, now: Date) {
  const age = (+now - +p.published) / day;
  return (
    age >= 1 && age <= 90 && p.reach >= 100 && tokenize(p.title).length >= 2
  );
}
// Require a direction that survives removing any one result in either group.
// Rank by the smallest remaining gap, never by a single breakout.
export function pattern(
  posts: Post[],
  network: string,
  format: string,
  goal: Goal,
  now: Date,
) {
  const cohort = posts.filter(
    (p) =>
      eligible(p, now) &&
      p.platform === network &&
      p.format.toLowerCase() === format.toLowerCase(),
  );
  return traits
    .flatMap(({ name, test }) => {
      const a = cohort.filter((p) => test(p.title)),
        b = cohort.filter((p) => !test(p.title));
      if (Math.min(a.length, b.length) < 4) return [];
      const values = (group: Post[]) =>
        group.map((p) => metric(p, goal)).sort((x, y) => x - y);
      const [yes, no] = [values(a), values(b)];
      const include = median(yes) > median(no);
      const [high, low] = include ? [yes, no] : [no, yes];
      const floor = median(high.slice(0, -1)) - median(low.slice(1));
      if (floor < 0.05) return [];
      return [
        {
          name,
          include,
          high: median(high),
          low: median(low),
          n: high.length,
          m: low.length,
          floor,
        },
      ];
    })
    .sort((a, b) => b.floor - a.floor)[0];
}

export function writingTest(
  posts: Post[],
  network: string,
  format: string,
  goal: Goal,
  now: Date,
) {
  const signal = pattern(posts, network, format, goal, now);
  if (!signal) return;
  return { goal, opening: (signal.include ? "try " : "avoid ") + signal.name };
}

export function shortlist(
  posts: Post[],
  goal: Goal,
  now: Date,
  outcomes: Outcomes | null,
  watch: Watch,
  sales: { id: string; amount: number; currency: string; count: number }[] = [],
) {
  const qualified = posts.filter((p) => eligible(p, now));
  return qualified
    .flatMap((p) => {
      const peers = qualified.filter(
        (q) =>
          q.platform === p.platform && q.format === p.format && p.id !== q.id,
      );
      if (peers.length < 3) return [];
      const baseline = median(peers.map((q) => metric(q, goal)));
      const value = metric(p, goal);
      const outcome = outcomes?.[p.id];
      const orders = sales.filter((o) => o.id === p.id);
      if (
        value <= baseline &&
        !outcome?.bookings &&
        !outcome?.leads &&
        orders.length === 0 &&
        !outcome?.external
      )
        return [];
      const repeated = posts.some(
        (q) =>
          q.platform === p.platform &&
          +q.published > +p.published &&
          +q.published <= +now &&
          +now - +q.published < 21 * day &&
          affinity(q.title, p.title).score >= 0.5,
      );
      const reference = watch
        .filter((w) => w.network === p.platform && w.views > w.baseline)
        .map((w) => ({
          creator: w.creator,
          lift: w.views / w.baseline,
          ...affinity(w.title, p.title),
        }))
        .filter((w) => w.common.length >= 2)
        .sort((a, b) => b.score - a.score)[0];
      const age = Math.floor((+now - +p.published) / day);
      return [
        {
          id: p.id,
          title: p.title,
          network: p.platform,
          format: p.format,
          age,
          baseline,
          value,
          count: peers.length,
          repeated,
          reference,
          outcome,
          orders,
          priority:
            ((value - baseline) * p.reach) /
            (p.reach + median(peers.map((q) => q.reach))),
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(a.repeated) - Number(b.repeated) || b.priority - a.priority,
    );
}
export function reviewOpening(
  text: string,
  recent: string[],
  language: string,
  avoid: string,
  signal?: ReturnType<typeof pattern>,
) {
  const words = tokenize(text);
  if (words.length < 2) return;
  const flags: string[] = [];
  const notes: string[] = [];
  if (words.length > 16)
    flags.push("Move the second thought into the next line.");
  if (
    /\b(unlock|elevate|game[ -]changer|revolutionize|delve|in today.s world|ultimate guide)\b/i.test(
      text,
    )
  )
    flags.push("Replace the stock promise with something you observed.");
  const normalized = " " + words.join(" ") + " ";
  const matches = (source: string) =>
    source
      .split(/[,;\n]/)
      .map((s) => tokenize(s).join(" "))
      .find((s) => s.length >= 3 && normalized.includes(" " + s + " "));
  const banned = matches(avoid);
  if (banned) flags.push("Brand Brain flags “" + banned + "”.");
  const phrase = matches(language);
  if (phrase && !banned)
    notes.push("Uses customer language · “" + phrase + "”");
  const match = recent
    .map((title) => ({ title, ...affinity(title, text) }))
    .sort((a, b) => b.score - a.score)[0];
  if (match && match.score >= 0.6)
    flags.push("Close to a published opening · " + match.title);
  const trait = traits.find((t) => t.name === signal?.name);
  if (trait && signal && trait.test(text) === signal.include)
    notes.push("Fits the " + signal.name + " experiment.");
  if (!/\d/.test(text) && terms(text).size < 3)
    flags.push("Name a specific moment, object or constraint.");
  return {
    words: words.length,
    flags,
    notes,
    score: Math.max(1, Math.min(10, 8 + notes.length - 2 * flags.length)),
  };
}

// Reconcile on exact normalized title within a single cohort. Ambiguous
// duplicates stay visible as counts instead of silently picking a winner.
export function observedOpening(
  posts: Post[],
  hook: string,
  network: string,
  format: string,
  goal: Goal,
  now: Date,
) {
  const key = tokenize(hook).join(" ");
  if (!key) return;
  const hits = posts.filter(
    (p) =>
      p.platform === network &&
      p.format === format &&
      eligible(p, now) &&
      tokenize(p.title).join(" ") === key,
  );
  if (!hits.length) return;
  return {
    count: hits.length,
    median: median(hits.map((p) => metric(p, goal))),
  };
}

export function sourceLine(notes: string, topic: string) {
  return notes
    .split(/\n+|(?<=[.?!])\s+/u)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8 && s.length <= 180 && s !== topic)
    .map((text) => ({ text, score: affinity(text, topic).score }))
    .sort((a, b) => b.score - a.score)[0]?.text;
}
