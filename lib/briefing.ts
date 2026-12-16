import { evidence, type Brain } from "./intelligence";
import type { Post } from "./week";
import { rate } from "./calendar";
import type { CustomerAnswers } from "./customers";

export type Step = {
  title: string;
  detail: string;
  href: string;
  minutes: number;
  topic?: string;
  format?: "idea" | "carousel" | "reel";
};
export type Brief = { title: string; note: string; steps: Step[] };
const day = 86400000;
export function comparePeriods(posts: Post[], now: Date) {
  const eligible = posts.filter(
    (p) =>
      p.reach >= 100 &&
      +now - +p.published >= day &&
      +now - +p.published < 29 * day,
  );
  const current = eligible.filter((p) => +now - +p.published < 15 * day);
  const previous = eligible.filter((p) => +now - +p.published >= 15 * day);
  const median = (list: Post[]) => {
    const values = list.map(rate).sort((a, b) => a - b);
    return (
      (values[Math.floor(values.length / 2)] +
        values[Math.floor((values.length - 1) / 2)]) /
      2
    );
  };
  return [...new Set(current.map((p) => p.platform))].flatMap((network) => {
    const a = current.filter((p) => p.platform === network),
      b = previous.filter((p) => p.platform === network);
    if (a.length < 3 || b.length < 3) return [];
    return [
      {
        network,
        current: median(a),
        previous: median(b),
        count: a.length,
        before: b.length,
      },
    ];
  });
}
export function dailyPlan(input: {
  posts: Post[];
  now: Date;
  goal: Brain["goal"];
  review: number;
  approved: number;
  qualified: number;
  handoff: number;
  planned: number;
  drafts: number;
  minutes: number;
}): Brief {
  const best = evidence(input.posts, input.goal, input.now)[0];
  const options: Step[] = [];
  if (input.handoff)
    options.push({
      title: "Review a conversation",
      detail: "A lead is waiting for a human response.",
      minutes: 5,
      href: "/agents?stage=Handoff",
    });
  if (input.review)
    options.push({
      title: "Review a draft",
      detail:
        input.review +
        " waiting for feedback. Check the opening and next step.",
      minutes: 5,
      href: "/review",
    });
  if (input.approved)
    options.push({
      title: "Schedule approved work",
      detail: input.approved + " approved posts have no date.",
      minutes: 5,
      href: "/content?state=approved&plan=undated",
    });
  if (input.qualified)
    options.push({
      title: "Follow up with a qualified lead",
      detail: "Read the thread and check their last question before replying.",
      minutes: 5,
      href: "/agents?stage=Qualified",
    });
  if (best)
    options.push({
      title: "Build on a strong post",
      detail:
        best.top.title +
        " · " +
        best.value.toFixed(2) +
        "% " +
        input.goal.toLowerCase() +
        " per reach vs " +
        best.median.toFixed(2) +
        "% median.",
      minutes: 15,
      href: "/week?post=" + best.top.id,
      topic: "Use a new example to follow up on this topic: " + best.top.title,
    });
  if (input.drafts)
    options.push({
      title: "Finish one draft",
      detail: "Read the opening aloud and remove any repeated setup.",
      minutes: 10,
      href: "/content?state=draft",
    });
  options.push(
    {
      title: "Save a promising hook",
      detail: "Find an example you can support with your own experience.",
      minutes: 5,
      href: "/trends",
    },
    {
      title: "Outline your next week",
      detail: "Start with a question customers asked this week.",
      minutes: 15,
      href: "/week",
    },
    {
      title: "Record a short answer",
      detail: "Explain one step and show an example.",
      minutes: 10,
      href: "/reels",
    },
  );
  const steps: Step[] = [];
  let left = input.minutes;
  for (const option of options)
    if (option.minutes <= left && steps.length < 3) {
      steps.push(option);
      left -= option.minutes;
    }
  return {
    title: "Your next " + (input.minutes - left) + " minutes",
    note:
      input.planned +
      " upcoming posts · Estimated time for up to three priorities",
    steps,
  };
}

const words = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const phrase = (s: string) => words(s).join(" ");
export function reviewCopy(
  lines: string[],
  caption: string,
  brain: Brain | null,
  customer?: CustomerAnswers,
) {
  const original = [...lines, caption].join("\n");
  const copy = " " + phrase(original) + " ";
  const matches = (list: string) => [
    ...new Set(
      list
        .split(/[,;\n]/)
        .map((x) => x.trim())
        .filter((x) => phrase(x) && copy.includes(" " + phrase(x) + " ")),
    ),
  ];
  const avoid = matches(
    [
      brain?.avoid,
      customer?.avoid,
      "game changer,unlock your potential,in today's fast paced world,delve into,elevate your",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  const used = matches(customer?.language || brain?.language || "");
  const findings: string[] = [];
  if (avoid.length)
    findings.push(
      "Review these phrases against your voice guide: " +
        avoid.slice(0, 4).join(" · "),
    );
  if (words(lines[0] ?? "").length > 12)
    findings.push(
      "Shorten the opening to one promise. Try moving the context to the next line.",
    );
  const repeated = lines.find(
    (line, i) =>
      phrase(line) && lines.slice(0, i).some((l) => phrase(l) === phrase(line)),
  );
  if (repeated) findings.push("Repeated line: " + repeated.slice(0, 80));
  if (/\b(guaranteed?|always|never|proven)\b|\d\s*%/i.test(original))
    findings.push(
      "Verify the numbers and absolute claims. Add the source or narrow the promise.",
    );
  if (
    !/[?]|\b(try|save|share|book|reply|comment|send|download|follow|join|visit|watch)\b/i.test(
      [lines.at(-1), caption.slice(-180)].join(" "),
    )
  )
    findings.push("Consider ending with one specific next step.");
  if (used.length)
    findings.push(
      "Reader language in the draft: " + used.slice(0, 3).join(" · "),
    );
  if (customer) {
    findings.push(
      "Would someone trying to “" +
        customer.desire +
        "” recognize their problem in the opening?",
    );
    const objection = customer.objections.find(
      (o) => !matches(o.answer).length,
    );
    if (objection)
      findings.push(
        "Reader question to check: " +
          objection.concern +
          " Suggested response from the profile: " +
          objection.answer,
      );
  }
  if (brain || customer) {
    const signals = [
      ...(brain?.avoid || customer?.avoid
        ? [{ pass: !avoid.length, name: "avoided wording" }]
        : []),
      ...(customer?.language || brain?.language
        ? [{ pass: used.length > 0, name: "reader vocabulary" }]
        : []),
      { pass: !repeated, name: "distinct lines" },
      { pass: words(lines[0] ?? "").length <= 12, name: "concise opening" },
    ];
    findings.unshift(
      "Writing checklist · " +
        signals.filter((s) => s.pass).length +
        "/" +
        signals.length +
        " passed. " +
        signals.map((s) => (s.pass ? "✓ " : "Review ") + s.name).join(" · "),
    );
    if (customer)
      findings.push(
        {
          unaware:
            "Start with a moment they recognise before naming the problem.",
          problem_aware: "Explain what they can try next and why it helps.",
          solution_aware:
            "Show a concrete difference between the options they are comparing.",
          ready: "Give a clear next step and address any remaining hesitation.",
        }[customer.stage],
      );
  }
  return findings.length
    ? findings
    : [
        "No common wording flags. Read the opening aloud and check the facts before publishing.",
      ];
}
