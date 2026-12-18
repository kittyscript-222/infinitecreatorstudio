import { affinity } from "./editorial-lab";
import { stages, type CustomerAnswers } from "./customers";
import type { Draft } from "./ai/model";
import { rhythmTraits, type CopyEdit } from "./creative-memory";

function closest<T>(values: T[], read: (item: T) => string, topic: string) {
  return values
    .map((v) => ({ v, weight: affinity(read(v), topic).score }))
    .sort((a, b) => b.weight - a.weight)[0]?.v;
}
export function creativeBrief(
  topic: string,
  format: string,
  intent: Draft["intent"],
  reader: CustomerAnswers,
  offer?: string,
) {
  const problem = reader.problem || reader.day;
  const objection = closest(reader.objections, (o) => o.concern, topic);
  const phrase = closest(
    reader.language.split("\n").filter((x) => x.trim()),
    (s) => s,
    topic,
  );
  const tension =
    intent === "Sell" && objection?.concern
      ? objection.concern
      : problem || phrase || reader.tried;
  const proof =
    /\b(I|we|my|our)\b/i.test(topic) &&
    /\b(saw|did|made|learned|lost|chose|tried|worked|filmed|found|stopped)\b/i.test(
      topic,
    );
  const close =
    intent === "Sell"
      ? offer
        ? "Invite a question about " + offer + "."
        : "Offer a single next step."
      : intent === "Brand"
        ? "Ask readers which part of the experience they recognize."
        : "Leave the reader with one step worth saving.";
  return {
    reader: reader.who,
    stage: reader.who ? stages[reader.stage] : undefined,
    tension,
    language: phrase,
    previousAttempt: reader.tried,
    desiredOutcome: reader.desire,
    objection: intent === "Sell" ? objection : undefined,
    objective:
      intent === "Sell"
        ? "Qualified inquiries"
        : intent === "Brand"
          ? "Trust and conversation"
          : "Reach and saves",
    format,
    structure:
      format === "Reel"
        ? "Start on the action, show the change, then explain it."
        : format === "Carousel"
          ? "Put a specific tension on the cover. Walk through one example before giving the next step."
          : format === "Story"
            ? "Show a moment, the decision, then an invitation to reply."
            : "Lead with an observation, then give a worked example.",
    evidence: proof
      ? "Use the supplied experience. Retain its limits."
      : "Demonstrate a process. Ask for a real example before telling a first-person story.",
    close,
  };
}

// Derive a preference only if the creator repeatedly made the same change.
export function editSignature(edits: CopyEdit[], kind: string) {
  const rows = [
    ...new Map(
      edits.filter((e) => e.kind === kind).map((e) => [e.id, e]),
    ).values(),
  ].slice(0, 16);
  const tests: [string, string, RegExp][] = [
    [
      "Keep contractions",
      "Expand contractions",
      /\b(?:\w+['’](?:m|ve|ll|re|d)|\w+n['’]t)\b/i,
    ],
    [
      "Include a specific scene",
      "Open directly with the point",
      /\b(?:yesterday|last (?:night|week)|this morning|at \d+\s*[ap]m)\b/i,
    ],
    [
      "Write conversational asides",
      "Avoid parenthetical asides",
      /\([^)]{3,}\)/,
    ],
    [
      "Use a personal perspective",
      "Address the reader directly",
      /\b(?:I|we|my|our)\b/i,
    ],
    ["Use short questions", "Prefer statements", /\?/],
  ];
  return tests.flatMap(([add, remove, pattern], i) => {
    const votes = rows
      .map(
        (e) =>
          Number(pattern.test(e.revised.join(" "))) -
          Number(pattern.test(e.original.join(" "))),
      )
      .filter(Boolean);
    const direction = votes[0];
    const count = votes.filter((n) => n === direction).length;
    if (count < 3 || count < 0.8 * votes.length || votes[1] !== direction)
      return [];
    return [
      {
        id: kind + "." + rhythmTraits[i].id,
        instruction: direction > 0 ? add : remove,
        count,
        total: votes.length,
      },
    ];
  });
}
export function suggestToday(
  topic: string,
  reader: CustomerAnswers,
  recent: string[],
  winner?: string,
) {
  const angles = [
    [
      reader.tried,
      "Why a familiar approach stalls",
      "What would you check first before trying this again?",
    ],
    [
      reader.problem,
      "A small decision",
      "Show one small decision that could change this situation.",
    ],
    [
      reader.objections[0]?.concern,
      "A buyer’s question",
      "Explain when it makes sense to wait and when to act.",
    ],
    [
      reader.desire,
      "First signs of progress",
      "Show how to recognize one small sign of progress.",
    ],
    [
      winner,
      "Another angle on a past post",
      "Show a counterexample or exception to the original advice.",
    ],
    [
      topic,
      "A practical walkthrough",
      "Walk through one choice a beginner faces. Show a worked example.",
    ],
  ] as const;
  const intents: Draft["intent"][] = [
    "Brand",
    "Grow",
    "Sell",
    "Brand",
    "Grow",
    "Grow",
  ];
  const unique = angles.flatMap(([subject, label, direction], i) =>
    subject?.trim()
      ? [
          {
            label,
            intent: intents[i],
            title: subject.slice(0, 190),
            direction,
            used: recent.some((s) => affinity(s, subject).score > 0.55),
          },
        ]
      : [],
  );
  return unique.sort((a, b) => Number(a.used) - Number(b.used));
}
