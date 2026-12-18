import { Temporal } from "@js-temporal/polyfill";
import type { Card, Post } from "./week";
import { rate } from "./calendar";

export type Objective = "Engagement" | "Saves" | "Shares";
type Sample = Pick<
  Post,
  | "platform"
  | "format"
  | "published"
  | "reach"
  | "likes"
  | "comments"
  | "shares"
  | "saves"
>;
export function formatEvidence(
  posts: Sample[],
  target: string,
  objective: Objective,
  now: Date,
) {
  const eligible = posts.filter(
    (p) =>
      p.platform === target &&
      p.reach > 0 &&
      +p.published <= +now &&
      +p.published >= +now - 90 * 86400000,
  );
  function group(format: string) {
    const values = eligible
      .filter((p) => p.format === format)
      .map((p) =>
        objective === "Engagement"
          ? rate(p)
          : (100 * (objective === "Shares" ? p.shares : p.saves)) / p.reach,
      )
      .sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    return {
      count: values.length,
      median: values.length
        ? (values[mid] + values[Math.floor((values.length - 1) / 2)]) / 2
        : 0,
    };
  }
  const reels = group("Reel"),
    carousels = group("Carousel");
  const preferred: Card["kind"] | undefined =
    Math.min(reels.count, carousels.count) < 3 ||
    Math.abs(reels.median - carousels.median) < 0.01
      ? undefined
      : reels.median > carousels.median
        ? "reel"
        : "carousel";
  return { preferred, reels, carousels };
}

// The opening doubles as a usable first line for the local template.
export const angles = [
  [
    "A first step toward",
    "Demonstrate one small change a beginner can make today.",
  ],
  [
    "A simple checklist for",
    "Walk through the three things to prepare before starting.",
  ],
  [
    "What changed my mind about",
    "Describe a real moment that changed your approach.",
  ],
  [
    "One question to ask before",
    "Answer a beginner question using their own words.",
  ],
  ["A mistake to avoid with", "Show the mistake and correct it on screen."],
  ["Two paths to", "Compare the cost and effort of two approaches."],
  ["A quick test for", "Give readers a way to check their progress."],
  [
    "What nobody sees behind",
    "Show a behind-the-scenes decision and its tradeoff.",
  ],
  [
    "A ten-minute exercise for",
    "Demonstrate an exercise with a timer and a clear stopping point.",
  ],
  [
    "The hidden cost of",
    "Name one overlooked expense and how to budget for it.",
  ],
  [
    "A common myth about",
    "Contrast one misconception with verifiable evidence.",
  ],
  ["How to measure", "Explain one useful metric with an example calculation."],
  [
    "What to keep when simplifying",
    "Show what you would remove from a busy workflow.",
  ],
  [
    "A practical example of",
    "Walk through an example using only details you can share.",
  ],
  ["The first sign of progress with", "Identify a small observable milestone."],
  [
    "Where people get stuck with",
    "Address a recurring obstacle without blaming the reader.",
  ],
  ["A reader question about", "Answer an anonymized audience question."],
  ["The tools I use for", "Demonstrate a tool and a free alternative."],
  [
    "Before and after",
    "Compare two versions of the same work and explain the edits.",
  ],
  [
    "What I would change about",
    "Reflect on a genuine lesson and one change to try.",
  ],
  ["A useful shortcut for", "Show how to reduce one repetitive task."],
  [
    "The hardest part of",
    "Answer the most common objection with a concrete example.",
  ],
  [
    "A realistic timeline for",
    "Map the steps and note what can delay progress.",
  ],
  [
    "When to ask for help with",
    "Explain when to continue independently and when to seek support.",
  ],
  [
    "A decision guide to",
    "Show which option suits each of two different needs.",
  ],
  ["The next milestone in", "Help readers choose a clear goal for next month."],
  ["How to prepare for", "Show the first session or first day in detail."],
  ["What matters most for", "Rank three decisions by their practical impact."],
  ["A final check before", "Offer a short self-assessment and one next step."],
  [
    "What comes after",
    "Recap the series and invite a question for the next one.",
  ],
] as const;
export function campaignDates(start: string, pace: number, occupied: string[]) {
  if (![2, 3, 5, 7].includes(pace)) throw Error("Invalid cadence");
  const day = Temporal.PlainDate.from(start),
    taken = new Set(occupied);
  const dates: string[] = [];
  for (let offset = 0; offset < 30; offset += 7) {
    const available = Array.from({ length: Math.min(7, 30 - offset) }, (_, i) =>
      day.add({ days: offset + i }).toString(),
    ).filter((d) => !taken.has(d));
    const count = Math.min(
      available.length,
      Math.ceil((Math.min(7, 30 - offset) * pace) / 7),
    );
    for (let i = 0; i < count; i++)
      dates.push(available[Math.floor((i * available.length) / count)]);
  }
  return dates;
}
// Prefer an angle supported by the actual excerpt. Resolve all matches before
// filling gaps so an earlier generic slot cannot steal a later specific match.
export function matchAngles(excerpts: string[]) {
  const rules: [number, RegExp][] = [
    [18, /\bbefore\b.*\bafter\b/i],
    [9, /[$€£]|\b(price|budget|costs?|expensive|paid)\b/i],
    [4, /\b(mistake|wrong|error|failed|forgot)\b/i],
    [10, /\b(myth|misconception|untrue)\b/i],
    [17, /\b(tool|software|app|equipment|gear)\b/i],
    [11, /\b(measure|ratio|average|percent|metric)\b|\d%/i],
    [22, /\b(weeks?|months?|timeline|deadline|delay)\b/i],
    [8, /\b(ten|10)[ -]minutes?\b/i],
    [16, /[?？]/],
    [2, /\b(changed my mind|used to think|believed)\b/i],
    [5, /\b(versus|vs|compare|both options)\b/i],
    [1, /\b(checklist|prepare|pack|supplies)\b/i],
    [13, /\b(for example|for instance)\b/i],
    [19, /\b(lesson|learned|differently)\b/i],
    [21, /\b(objection|hesitate|worried|afraid)\b/i],
    [20, /\b(shortcut|faster|save time)\b/i],
  ];
  const used = new Set<number>();
  const selected = excerpts.map((line) => {
    const found = rules.find(([n, re]) => !used.has(n) && re.test(line));
    if (found) used.add(found[0]);
    return found?.[0];
  });
  return selected.map((n, i) => {
    if (n !== undefined) return n;
    const base = Math.floor((i * angles.length) / excerpts.length);
    let next = base;
    for (let j = 0; j < angles.length && used.has(next); j++)
      next = (next + 1) % angles.length;
    used.add(next);
    return next;
  });
}
export function campaignCards(
  dates: string[],
  topic: string,
  source: string,
  platform: Card["platform"],
  sell: boolean,
  preferred?: Card["kind"],
): Card[] {
  const highlights = transcriptHighlights(source, dates.length);
  const notes = highlights.length
    ? highlights
    : source.trim()
      ? [source.trim()]
      : [];
  const focus = topic.trim().replace(/\s+/g, " ").slice(0, 150);
  if (focus.length < 2 || dates.length > 30)
    throw Error("Check topic and dates");
  const excerpts = dates.map(
    (_, i) =>
      notes[Math.floor((i * notes.length) / dates.length)]?.slice(0, 500) ?? "",
  );
  const positions = matchAngles(excerpts);
  return dates.map((date, i) => {
    const position = positions[i];
    const intent =
      sell && (i === dates.length - 1 || (i + 1) % 5 === 0)
        ? "Sell"
        : i % 3 === 1
          ? "Brand"
          : "Grow";
    const kind = preferred
      ? i % 3 === 1
        ? preferred === "reel"
          ? "carousel"
          : "reel"
        : preferred
      : i % 2
        ? "carousel"
        : "reel";
    const prompt =
      angles[position][1] +
      (intent === "Sell"
        ? " Connect it to the offer and give one next step."
        : "");
    const note = excerpts[i];
    return {
      date,
      brief: [focus, prompt, note].filter(Boolean).join("\n"),
      intent,
      kind,
      mode:
        intent === "Brand" ? "Story" : kind === "carousel" ? "List" : "Teach",
      platform,
      filmed: false,
      angle: position,
    };
  });
}

// Split by sentence, then spread the strongest independent details over the
// full recording. Keep original wording for the creator to review.
export function transcriptHighlights(source: string, slots: number) {
  const sentences = Array.from(
    new Set(
      source
        .slice(0, 50000)
        .split(/\n+|(?<=[.!?])\s+/u)
        .map((line) => line.trim().replace(/\s+/g, " "))
        .filter((line) => line.length >= 12),
    ),
  );
  const score = (line: string) =>
    Number(/\d/.test(line)) * 3 +
    Number(
      /\b(because|learned|instead|example|mistake|changed|first|before|after)\b/i.test(
        line,
      ),
    ) *
      2 +
    Number(line.length >= 35 && line.length <= 200) * 2 -
    Number(/^(and|so|um|uh|but|yeah)\b/i.test(line)) * 2;
  const count = Math.min(slots, sentences.length);
  return Array.from({ length: count }, (_, i) =>
    sentences
      .slice(
        Math.floor((i * sentences.length) / count),
        Math.floor(((i + 1) * sentences.length) / count),
      )
      .sort((a, b) => score(b) - score(a))[0]
      .slice(0, 500),
  );
}

// Substitute one slot in the same cadence week. Never silently move the launch.
export function anchorLaunch(
  dates: string[],
  start: string,
  launch: string,
  occupied: string[],
) {
  const origin = Temporal.PlainDate.from(start);
  const offset = (d: string) => origin.until(Temporal.PlainDate.from(d)).days;
  const delta = offset(launch);
  if (delta < 0 || delta >= 30 || occupied.includes(launch)) return [];
  if (dates.includes(launch)) return dates;
  const week = dates.filter(
    (d) => Math.floor(offset(d) / 7) === Math.floor(delta / 7),
  );
  const nearest = week.sort(
    (a, b) => Math.abs(offset(a) - delta) - Math.abs(offset(b) - delta),
  )[0];
  if (!nearest) return [];
  return dates.map((d) => (d === nearest ? launch : d)).sort();
}
export function launchSequence(cards: Card[], launch: string): Card[] {
  const date = Temporal.PlainDate.from(launch);
  return cards.map((card, i) => {
    const delta = date.until(Temporal.PlainDate.from(card.date)).days;
    const [phase, prompt, intent] =
      delta < -10
        ? ([
            "Awareness",
            "Show the everyday cost of the problem and one useful first step.",
            "Grow",
          ] as const)
        : delta < -4
          ? ([
              "Proof",
              "Describe a real example and explain how you measured the result.",
              "Brand",
            ] as const)
          : delta < 0
            ? ([
                "Preview",
                "Demonstrate the method and invite questions before launch.",
                "Brand",
              ] as const)
            : delta === 0
              ? ([
                  "Launch",
                  "Introduce the offer, its intended audience and a single next step.",
                  "Sell",
                ] as const)
              : i % 3 === 0
                ? ([
                    "Education",
                    "Teach a practical lesson that stands on its own.",
                    "Grow",
                  ] as const)
                : i % 3 === 1
                  ? ([
                      "Questions",
                      "Answer a real buying objection using verified terms.",
                      "Sell",
                    ] as const)
                  : ([
                      "Follow-up",
                      "Explain who benefits from the offer and who should skip it.",
                      "Sell",
                    ] as const);
    const [topic, angle, ...notes] = card.brief.split("\n");
    return {
      ...card,
      intent,
      mode:
        intent === "Brand"
          ? "Story"
          : card.kind === "carousel"
            ? "List"
            : "Teach",
      brief: [topic, phase + " · " + prompt + " " + angle, ...notes]
        .join("\n")
        .slice(0, 900),
    };
  });
}

export const journey = [
  {
    phase: "Story",
    prefix: "The moment that changes how we see",
    step: "Show the moment a familiar problem becomes visible. Use a real scene or pose it as a question.",
    question: "Where does that moment show up in your day?",
  },
  {
    phase: "Lesson",
    prefix: "The first ten minutes of",
    step: "Show one small step a beginner can try, then explain how to check the result.",
    question: "What would you try first?",
  },
  {
    phase: "Myth",
    prefix: "One assumption worth testing about",
    step: "Name a common belief and show a concrete counterexample. Keep the limits of the example clear.",
    question: "When would the old advice still apply?",
  },
  {
    phase: "Proof",
    prefix: "A simple way to test",
    step: "Show a before and after from the source. If you lack evidence, demonstrate how to test the idea instead.",
    question: "What would you measure before deciding?",
  },
  {
    phase: "Behind the scenes",
    prefix: "The work you rarely see behind",
    step: "Take the reader through a decision, the alternative and the tradeoff.",
    question: "Which part would you do differently?",
  },
  {
    phase: "Objection",
    prefix: "What gets in the way of",
    step: "Answer one reader concern with a specific example. Acknowledge when the concern is valid.",
    question: "What would you need to know to feel ready?",
  },
  {
    phase: "Invitation",
    prefix: "Your next step with",
    step: "Say who this is for and give one action the reader can take today.",
    question: "Would you like help getting started?",
  },
] as const;

export function journeyCards(
  dates: string[],
  topic: string,
  source: string,
  platform: Card["platform"],
  offer: string | undefined,
  posts: Sample[],
  now: Date,
): Card[] {
  const focus = topic.trim().replace(/\s+/g, " ").slice(0, 150);
  if (focus.length < 2 || dates.length !== 7)
    throw Error("Choose a topic and seven available dates.");
  const notes = transcriptHighlights(source, 7);
  if (!notes.length && source.trim()) notes.push(source.trim());
  const formats = (["Engagement", "Saves", "Shares"] as const).map(
    (o) => formatEvidence(posts, platform, o, now).preferred,
  );
  return journey.map(({ phase, step }, i) => {
    const kind =
      formats[[0, 1, 2, 1, 0, 0, 0][i]] ?? (i % 2 ? "carousel" : "reel");
    const note = notes.length
      ? notes[Math.floor((i * notes.length) / 7)].slice(0, 460)
      : "";
    const sell = i >= 5 && !!offer;
    return {
      date: dates[i],
      kind,
      platform,
      filmed: false,
      intent: sell ? "Sell" : i === 1 || i === 2 ? "Grow" : "Brand",
      mode: i === 0 || i === 4 ? "Story" : kind === "reel" ? "Teach" : "List",
      brief: [
        focus,
        phase +
          " · " +
          step +
          (sell
            ? " Use the offer " + offer!.replace(/\s+/g, " ").slice(0, 90) + "."
            : ""),
        note,
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 900),
    };
  });
}
