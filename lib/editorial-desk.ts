import { type Draft, check } from "./ai/model";
import { styleReview } from "./editorial-standards";
import { affinity } from "./editorial-lab";
import { violations, type Rules } from "./writing-rules";
import { editorialChecks } from "./editorial-checks";
import { wordCount } from "./draft-polish";
import { overlaps } from "./creative-review";

const generic =
  /\b(game changer|elevate your|unlock your|in today['’]s|let['’]s dive|unleash|transform your life|secret sauce|level up)\b/i;
const concrete =
  /\b(when|before|after|yesterday|today|morning|instead|first|because|example|try|saw|made|learned|changed|tested)\b|\d/i;
const useful =
  /\b(try|write|pick|choose|add|remove|save|use|start|check|open|compare|step|set|ask|record|show)\b/i;
const closing =
  /\b(save|share|send|follow|reply|book|dm|comment|visit|join|email|message|link|apply|order|ask|shop|try|subscribe|register)\b|[?？]/i;
const sell =
  /\b(book|dm|message|order|shop|join|buy|apply|link|reply|register|email|visit|subscribe)\b/i;
function mark(
  label: string,
  advice: string,
  checks: [boolean, string][],
  line: number,
) {
  const missing = checks.filter(([ok]) => !ok).map(([, message]) => message);
  return {
    label,
    advice,
    score: Math.round(100 * (1 - missing.length / checks.length)),
    missing,
    line,
  };
}
export function editorialDesk(d: Draft, rules: Rules, previous: string[] = []) {
  const hook = d.lines[0],
    middle = d.lines.slice(1, -1).join(" "),
    all = [...d.lines, d.caption].join(" ");
  const close = d.lines.at(-1)! + " " + d.caption;
  const sizes = d.lines.map(wordCount);
  const longest = sizes.indexOf(Math.max(...sizes));
  const faults = violations(d, rules);
  const issues = editorialChecks(d);
  const repeats = overlaps(d.lines);
  const focus = affinity(d.topic, all).common;
  const relevant = affinity(d.reader, all).common;
  const direct = /\b(you|your|yours|you’re)\b/i.test(all);
  const reused = previous.some((other) => {
    const match = affinity(hook, other);
    return (
      hook.trim().toLowerCase() === other.trim().toLowerCase() ||
      (match.common.length >= 3 && match.score >= 0.75)
    );
  });
  const jobs = [
    mark(
      "Opening",
      "Lead with the moment or question the post answers.",
      [
        [sizes[0] >= 3, "Give enough context"],
        [sizes[0] <= rules.hook, "Shorten the hook"],
        [!generic.test(hook), "Remove stock phrasing"],
        [
          concrete.test(hook) || /[?？]/.test(hook),
          "Add an observable detail or question",
        ],
      ],
      0,
    ),
    mark(
      "Audience fit",
      "Use one situation and the reader’s own vocabulary.",
      [
        [direct || !!relevant.length, "Make the reader clear"],
        [!!focus.length, "Name the subject from the brief"],
        [!d.reader || !!relevant.length, "Use a term from the reader brief"],
      ],
      1,
    ),
    mark(
      "Originality",
      "Replace repeated language with a different observation.",
      [
        [!generic.test(all), "Replace stock phrases"],
        [!reused, "Opening resembles a recent draft. Try another angle."],
        [!repeats.length, "Separate overlapping lines"],
        [
          new Set(d.lines.map((x) => x.trim().toLowerCase())).size ===
            d.lines.length,
          "Remove repeated lines",
        ],
      ],
      reused ? 0 : (repeats[0]?.second ?? 1),
    ),
    mark(
      "Emotional detail",
      "Describe what changed in a real moment.",
      [
        [
          /\b(worry|felt|stuck|hard|wanted|frustrat\w*|hesitat\w*|afraid|surprised|feels?|wish|lost|tired|relief|struggle|mistake)\b/i.test(
            all,
          ),
          "Show the tension",
        ],
        [concrete.test(middle), "Show what happened"],
        [
          /\b(but|until|after|instead|because|then|changed|now|result)\b/i.test(
            middle,
          ),
          "Connect the turning point",
        ],
      ],
      1,
    ),
    mark(
      "Voice and rules",
      "Follow this profile’s writing rules and keep natural wording.",
      [
        [!faults.length, "Resolve writing rule flags"],
        [!generic.test(all), "Use original language"],
        [!issues.some((i) => i.revise), "Resolve copy checks"],
      ],
      faults[0]?.line ?? issues.find((i) => i.revise)?.line ?? 0,
    ),
    mark(
      "Pacing",
      "Split the densest sentence and vary sentence lengths.",
      [
        [
          sizes[longest] <= (d.kind === "reel" ? 28 : 22),
          "Shorten the longest section",
        ],
        [new Set(sizes).size >= 3, "Vary sentence lengths"],
        [
          d.kind !== "reel" ||
            sizes.reduce((s, n) => s + n, 0) <= d.duration * 2.85,
          "Allow more time to speak",
        ],
      ],
      longest,
    ),
    mark(
      "Usefulness",
      "Give a practical example someone could share or try.",
      [
        [useful.test(middle), "Give a concrete action"],
        [concrete.test(middle), "Add a demonstration"],
        [
          /\b(save|send|share|keep|try|use)\b/i.test(close),
          "Make the takeaway reusable",
        ],
      ],
      Math.max(1, d.lines.length - 2),
    ),
    mark(
      d.intent === "Sell" ? "Conversion" : "Next step",
      "Close with one action that suits the goal.",
      [
        [closing.test(close), "Name a next step"],
        [d.intent !== "Sell" || sell.test(close), "Explain how to inquire"],
        [
          !issues.some((i) => i.area === "Next step"),
          "Choose a single request",
        ],
      ],
      d.lines.length - 1,
    ),
  ];
  const weakest = jobs.slice().sort((a, b) => a.score - b.score)[0];
  const flags = [
    ...styleReview(d, previous),
    ...faults,
    ...issues.filter((i) => i.revise || i.area === "Evidence"),
  ];
  return {
    jobs,
    flags,
    weakest,
    score: Math.round(jobs.reduce((n, j) => n + j.score, 0) / jobs.length),
  };
}
export function polish(
  d: Draft,
  rules: Rules,
  keep: number[],
  previous: string[] = [],
) {
  const current = editorialDesk(d, rules, previous);
  let next = d;
  const trim = (s: string) =>
    s
      .replace(
        /^(?:so,?\s+)?(?:let me just say(?: that)?|here['’]s the thing|let['’]s dive in|as you may know|to be honest)[,:.!]?\s+/i,
        "",
      )
      .replace(/\b(in order to)\b/gi, "to")
      .replace(/\b(at this point in time)\b/gi, "now")
      .trim();
  function accept(candidate: Draft) {
    if (
      check(candidate) ||
      candidate.lines.some((l) => !l.trim() || l.length > 240) ||
      candidate.caption.length > 1600 ||
      violations(candidate, rules).length
    )
      return;
    const before = editorialDesk(next, rules, previous),
      after = editorialDesk(candidate, rules, previous);
    if (
      after.score >= before.score &&
      after.flags.length <= before.flags.length
    )
      next = candidate;
  }
  accept({
    ...d,
    lines: d.lines.map((l, i) => (keep.includes(i) ? l : trim(l))),
    caption: keep.includes(d.lines.length) ? d.caption : trim(d.caption),
  });
  if (!keep.includes(0))
    for (const hook of d.variants) {
      if (
        !hook ||
        hook === next.lines[0] ||
        (/\p{N}|[$£€]/u.test(hook) && !d.lines.includes(hook))
      )
        continue;
      const candidate = { ...next, lines: [hook, ...next.lines.slice(1)] };
      if (
        editorialDesk(candidate, rules, previous).score >
        editorialDesk(next, rules, previous).score
      )
        accept(candidate);
    }
  const end = d.lines.length - 1;
  if (
    !keep.includes(end) &&
    !closing.test(next.lines[end] + " " + next.caption)
  ) {
    const line =
      d.intent === "Sell"
        ? "What would you like to know before you decide?"
        : d.intent === "Brand"
          ? "When have you noticed this yourself?"
          : "Which part would you try first?";
    if (next.lines[end].length + line.length < 239)
      accept({
        ...next,
        lines: [...next.lines.slice(0, end), next.lines[end] + " " + line],
      });
  }
  return {
    next,
    score: editorialDesk(next, rules, previous).score,
    before: current.score,
    changes: [...next.lines, next.caption].flatMap((text, i) =>
      text !== [...d.lines, d.caption][i] ? [{ i, text }] : [],
    ),
  };
}
