import { affinity } from "./editorial-lab";
import {
  checkpoint,
  type milestones,
  engagement,
  type Counts,
  type Snapshot,
} from "./measurements";
import type { CustomerAnswers } from "./customers";
import type { Draft } from "./ai/model";
export const goals = ["Engagement", "Shares", "Saves", "Comments"] as const;
export type Goal = (typeof goals)[number];
export type Observation = Counts & {
  id: string;
  title: string;
  published: Date;
  updatedAt: Date;
  history: Snapshot[];
};
const day = 86400000;
type Sample = {
  id: string;
  shares: number;
  comments: number;
  saves: number;
  title: string;
  published: number;
  seen: number;
  reach: number;
  rate: number;
};
function quantile(values: number[], q: number) {
  const sorted = values.slice().sort((a, b) => a - b);
  const i = q * (sorted.length - 1),
    a = Math.floor(i);
  return sorted[a] + (sorted[Math.ceil(i)] - sorted[a]) * (i - a);
}
const median = (values: number[]) => quantile(values, 0.5);
const mean = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length;
function perThousand(c: Counts, goal: Goal) {
  return goal === "Engagement"
    ? engagement(c) * 10
    : (1000 *
        (goal === "Shares"
          ? c.shares
          : goal === "Saves"
            ? c.saves
            : c.comments)) /
        c.reach;
}
// One observation per post. Never infer an old measurement from a later total.
function samples(
  posts: Observation[],
  goal: Goal,
  now: number,
  windowed = false,
) {
  const early: Sample[] = [],
    late: Sample[] = [];
  const ids = new Set<string>();
  for (const post of posts) {
    const published = +post.published;
    if (
      ids.has(post.id) ||
      !post.title.trim() ||
      published < now - 365 * day ||
      !(published <= now - day)
    )
      continue;
    ids.add(post.id);
    const points = [
      ...post.history.map((p) => ({ counts: p, seen: Date.parse(p.at) })),
      { counts: post, seen: +post.updatedAt },
    ]
      .filter(
        (p) =>
          p.seen >= published + day &&
          p.seen <= now &&
          p.seen <= published + 90 * day &&
          p.counts.reach >= 100 &&
          Number.isFinite(perThousand(p.counts, goal)),
      )
      .sort((a, b) => a.seen - b.seen);
    const first = points[0];
    if (!first) continue;
    const group = (
      windowed
        ? first.seen < published + 8 * day
        : first.seen <= published + 7 * day
    )
      ? early
      : late;
    group.push({
      id: post.id,
      shares: first.counts.shares,
      comments: first.counts.comments,
      saves: first.counts.saves,
      title: post.title,
      published,
      seen: first.seen,
      rate: perThousand(first.counts, goal),
      reach: first.counts.reach,
    });
  }
  const week = early.length >= 8 || early.length >= late.length;
  return {
    week,
    coverage: {
      early: early.length,
      late: late.length,
      excluded: ids.size - early.length - late.length,
    },
    rows: (week ? early : late).sort((a, b) => a.published - b.published),
  };
}
export function reachHistory(
  posts: Observation[],
  now: Date,
  windowed: boolean,
) {
  const { rows } = samples(posts, "Engagement", +now, windowed);
  const reach = rows.map((r) => r.reach);
  return {
    rows,
    range:
      reach.length >= 8
        ? {
            low: quantile(reach, 0.25),
            central: median(reach),
            high: quantile(reach, 0.75),
          }
        : null,
  };
}
export function atMilestone(
  posts: Observation[],
  hours: (typeof milestones)[number] | undefined,
  now: Date,
): Observation[] {
  if (!hours) return posts;
  return posts.flatMap((p) => {
    const hit = checkpoint(
      [
        ...p.history,
        {
          reach: p.reach,
          likes: p.likes,
          comments: p.comments,
          shares: p.shares,
          saves: p.saves,
          at: p.updatedAt.toISOString(),
        },
      ],
      p.published,
      hours,
      now,
    );
    if (!hit) return [];
    return [
      {
        ...p,
        reach: hit.reach,
        likes: hit.likes,
        comments: hit.comments,
        shares: hit.shares,
        saves: hit.saves,
        updatedAt: new Date(hit.at),
        history: [],
      },
    ];
  });
}
export function comparableCount(
  posts: Observation[],
  now: Date,
  windowed = false,
) {
  return samples(posts, "Engagement", +now, windowed).rows.length;
}
const features = [
  /\?/u,
  /\p{N}/u,
  /^(my|i|we|our)\b/i,
  /\b(you|your)\b/i,
  /\b(how|steps?|guide|try)\b/i,
  /\b(why|mistakes?|stop|cost|without)\b/i,
];
function similarity(a: string, b: string) {
  const semantic = affinity(a, b);
  const shared = features.filter((re) => re.test(a) && re.test(b)).length;
  const similarLength =
    Math.abs(a.trim().split(/\s+/).length - b.trim().split(/\s+/).length) <= 3;
  return {
    weight: Math.min(
      1,
      semantic.score + 0.15 * Math.min(shared, 3) + (similarLength ? 0.05 : 0),
    ),
    common: semantic.common,
  };
}
// Local regression with a robust cap and a prior of four full-weight peers.
function model(rows: Sample[], at: number, compare: typeof similarity) {
  const rates = rows.map((p) => p.rate);
  const base = median(rates);
  const low = quantile(rates, 0.1),
    high = quantile(rates, 0.9);
  function predict(title: string) {
    const peers = rows
      .map((p) => {
        const { weight, common } = compare(title, p.title);
        return {
          p,
          common,
          weight:
            weight < 0.19
              ? 0
              : weight *
                Math.min(1, Math.sqrt(p.reach / 500)) *
                Math.pow(0.5, (at - p.published) / (120 * day)),
        };
      })
      .filter((v) => v.weight > 0)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 12);
    const mass = peers.reduce((n, x) => n + x.weight, 0);
    const estimate =
      peers.length >= 3 && mass >= 1
        ? (base * 4 +
            peers.reduce(
              (n, x) => n + x.weight * Math.min(high, Math.max(low, x.p.rate)),
              0,
            )) /
          (4 + mass)
        : base;
    return { estimate, peers };
  }
  return { base, predict };
}
// Rolling-origin tests. Exclude same-time publications and snapshots collected
// after each simulated prediction, even for posts published much earlier.
function backtest(rows: Sample[], compare: typeof similarity) {
  const tests = rows.slice(-40).flatMap((target) => {
    const prior = rows.filter((row) => row.seen < target.published);
    if (prior.length < 12) return [];
    const { predict, base } = model(prior, target.published, compare);
    const value = predict(target.title).estimate;
    return [
      {
        title: target.title,
        published: target.published,
        value,
        base,
        y: target.rate,
      },
    ];
  });
  if (!tests.length) return;
  const errors = tests.map((t) => Math.abs(t.value - t.y));
  const mae = mean(errors);
  const baseline = mean(tests.map((t) => Math.abs(t.base - t.y)));
  let pairs = 0,
    hits = 0;
  // Evaluate which post beat its own contemporaneous baseline, avoiding
  // credit for simply following a general increase across the whole account.
  tests.forEach((a, i) => {
    for (const b of tests.slice(0, i)) {
      const actual = a.y - a.base - (b.y - b.base);
      if (Math.abs(actual) < 1e-8) continue;
      const delta = a.value - a.base - (b.value - b.base);
      pairs++;
      hits += Math.abs(delta) < 1e-8 ? 0.5 : actual * delta > 0 ? 1 : 0;
    }
  });
  const order = pairs ? hits / pairs : 0;
  const improved = (slice: typeof tests) =>
    slice.reduce(
      (n, t) => n + Math.abs(t.value - t.y) - Math.abs(t.base - t.y),
      0,
    ) < 0;
  const half = Math.floor(tests.length / 2);
  const stable = improved(tests.slice(0, half)) && improved(tests.slice(half));
  const drifting =
    tests.length >= 12 &&
    tests
      .slice(-6)
      .reduce(
        (sum, t) =>
          sum + Math.abs(t.value - t.y) - 1.1 * Math.abs(t.base - t.y),
        0,
      ) > 0;
  const passed =
    !drifting &&
    stable &&
    tests.length >= 12 &&
    pairs >= 30 &&
    baseline > 0 &&
    mae <= baseline * 0.95 &&
    order >= 0.6;
  return {
    drifting,
    stable,
    count: tests.length,
    mae,
    baseline,
    pairs,
    order,
    passed,
    recent: tests.slice(-5).reverse(),
    typicalMiss: median(errors),
    largeMiss: quantile(errors, 0.9),
  };
}
export function forecast(
  posts: Observation[],
  openings: string[],
  goal: Goal,
  now: Date,
  compare = similarity,
  windowed = false,
) {
  const { rows, week, coverage } = samples(posts, goal, +now, windowed);
  const stats = { week, coverage, count: rows.length };
  if (rows.length < 8) return { ...stats, report: null };
  const { base, predict } = model(rows, +now, compare);
  const test = backtest(rows, compare);
  const rates = rows.map((row) => row.rate);
  const candidates = Array.from(
    new Set(openings.map((s) => s.trim()).filter(Boolean)),
  ).map((title, index) => {
    const { estimate, peers } = predict(title);
    const supported =
      !!test?.passed &&
      peers.length >= 3 &&
      peers.reduce((sum, p) => sum + p.weight, 0) >= 1;
    const value = supported ? estimate : base;
    return {
      title,
      index,
      supported,
      matches: peers.length,
      value,
      peers: peers.slice(0, 3).map(({ p, common }) => ({
        title: p.title,
        rate: p.rate,
        reach: p.reach,
        common: common.slice(0, 3),
      })),
    };
  });
  const ranked = candidates
    .filter((c) => c.supported)
    .sort((a, b) => b.value - a.value);
  const leader =
    candidates[0]?.supported &&
    ranked.length >= 2 &&
    test &&
    ranked[0].value - ranked[1].value > test.mae
      ? ranked[0].index
      : null;
  return {
    ...stats,
    report: {
      base,
      test,
      low: quantile(rates, 0.25),
      high: quantile(rates, 0.75),
      leader,
      candidates,
    },
  };
}

export function copyChecks(
  d: Pick<Draft, "intent" | "lines" | "caption">,
  reader: CustomerAnswers,
) {
  const body = [...d.lines, d.caption].join(" ");
  const close = [d.lines.at(-1), d.caption].join(" ");
  const phrases = reader.language
    .split(/[,;\n]/)
    .map((v) => v.trim())
    .filter((v) => v.length >= 4);
  const matched = phrases.find((p) =>
    body.toLowerCase().includes(p.toLowerCase()),
  );
  const notes: string[] = [];
  if (matched)
    notes.push(
      "Customer wording found · “" +
        matched +
        "”. Check that it sounds natural aloud.",
    );
  else if (phrases.length)
    notes.push(
      "Try the reader’s own words in the first two lines · “" +
        phrases[0] +
        "”.",
    );
  else
    notes.push(
      "Add customer phrases to a reader profile to check language fit.",
    );
  if (
    reader.problem &&
    !affinity(reader.problem, d.lines.slice(0, 2).join(" ")).common.length
  )
    notes.push(
      "Can the reader recognize this problem in the opening? “" +
        reader.problem +
        "”",
    );
  if (d.intent === "Sell") {
    const stage = {
      unaware:
        "Start with a situation the reader can recognize before introducing your offer.",
      problem_aware:
        "Explain the cause of the problem and show how your offer addresses it.",
      solution_aware:
        "Give the reader one concrete way to compare this offer with what they have tried.",
      ready:
        "State the next step and what the reader receives after taking it.",
    };
    if (reader.who || reader.problem) notes.push(stage[reader.stage]);
    const objection =
      reader.objections.find((o) => affinity(o.concern, body).common.length) ||
      reader.objections[0];
    if (objection && !affinity(body, objection.answer).common.length)
      notes.push(
        "Address “" +
          objection.concern +
          "” with your approved answer · " +
          objection.answer,
      );
    if (reader.desire && !affinity(body, reader.desire).common.length)
      notes.push("Make the desired outcome concrete · " + reader.desire);
    if (
      !/\b(example|because|measured|demonstrate|before|after|case study|tested)\b/i.test(
        body,
      )
    )
      notes.push(
        "Show a demonstration or a verifiable example before asking for a decision.",
      );
    if (
      !/\b(book|reply|message|dm|visit|order|join|apply|buy|link|schedule|comment)\b/i.test(
        close,
      )
    )
      notes.push("End with one next step and explain what happens after it.");
  } else if (d.intent === "Grow")
    notes.push(
      "Show a useful step early. Who would a viewer send this to, and why?",
    );
  else
    notes.push(
      "Check for one firsthand detail that explains your point of view.",
    );
  if (/\b(guaranteed|always|never fails|everyone)\b|\d+\s*%/i.test(body))
    notes.push(
      "Verify absolute or numerical claims against your evidence before publishing.",
    );
  return notes;
}

// These are inspectable writing cues. They never move a predicted rate.
export function readerFit(
  lines: string[],
  reader: CustomerAnswers,
  recent: string[],
) {
  const phrases = (s: string) =>
    s
      .toLowerCase()
      .split(/[,;\n]/)
      .map((v) => v.trim())
      .filter((v) => v.length >= 3);
  const language = phrases(reader.language);
  const excluded = phrases(reader.avoid);
  const subjects = [
    reader.problem,
    reader.desire,
    ...reader.objections.map((v) => v.concern),
  ].filter(Boolean);
  return [...new Set(lines)]
    .map((title, index) => {
      const normalized = title.toLowerCase();
      const flags: string[] = [],
        matches: string[] = [];
      const avoid = excluded.find((v) => normalized.includes(v));
      if (avoid) flags.push("Avoid in this voice · " + avoid);
      const phrase = language.find((v) => normalized.includes(v));
      if (phrase) matches.push("Customer phrase · " + phrase);
      const common = Array.from(
        new Set(subjects.flatMap((topic) => affinity(topic, title).common)),
      );
      if (common.length)
        matches.push("Reader topic · " + common.slice(0, 3).join(", "));
      const echo = recent.find((v) => affinity(v, title).score >= 0.75);
      if (echo) flags.push("Similar published line · " + echo);
      return { index, title, flags, matches };
    })
    .sort(
      (a, b) =>
        a.flags.length - b.flags.length || b.matches.length - a.matches.length,
    );
}

// Reuse title comparisons across goals within this single account request.
// Counts, validation gates and candidate ordering stay independent for each goal.
export function compareGoals(
  posts: Observation[],
  openings: string[],
  now: Date,
  windowed = false,
) {
  const cache = new Map<string, Map<string, ReturnType<typeof similarity>>>();
  function compare(a: string, b: string) {
    let row = cache.get(a);
    if (!row) {
      row = new Map();
      cache.set(a, row);
    }
    const existing = row.get(b);
    if (existing) return existing;
    const value = similarity(a, b);
    row.set(b, value);
    return value;
  }
  const run = (goal: Goal) =>
    forecast(posts, openings, goal, now, compare, windowed);
  return {
    Engagement: run("Engagement"),
    Shares: run("Shares"),
    Saves: run("Saves"),
    Comments: run("Comments"),
  };
}

export function goalAdvice(goal: Goal, lines: string[], caption: string) {
  const body = lines.slice(1).join(" ");
  const close = [lines.at(-1), caption].join(" ");
  switch (goal) {
    case "Comments":
      return /[?？]/.test(close)
        ? "Read the final question aloud. Could someone answer from experience in one sentence?"
        : "Close with a specific choice or ask which step the reader found hardest.";
    case "Saves":
      return /\b(steps?|checklist|template|recipe|list|first|next)\b|[1-9][.)] /i.test(
        body,
      )
        ? "Make the steps easy to revisit. Put the essential instructions together at the end."
        : "Give readers something to return to, such as a checklist or a worked example they can reuse.";
    case "Shares":
      return /\b(friend|colleague|teammate|partner|client|someone)\b/i.test(
        body + " " + caption,
      )
        ? "Check that the recipient can understand the takeaway without seeing the original thread."
        : "Name a situation someone else will recognize. Make the takeaway useful to that person.";
    case "Engagement":
      return /\d/.test(lines[0])
        ? "Check that the body delivers the number or result promised in the opening."
        : "Show a concrete example in the second beat or slide, then give the reader one action.";
  }
}
