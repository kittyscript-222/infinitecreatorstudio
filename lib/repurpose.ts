import { transcriptHighlights } from "./director";
export const directions = [
  [
    "Teaching carousel",
    "Show the result first. Break the process into three steps, then close with one action.",
    "carousel",
    "Teach",
  ],
  [
    "Talking-head reel",
    "Open on the surprising detail. Explain why it mattered, then demonstrate one change.",
    "reel",
    "Teach",
  ],
  [
    "Story sequence",
    "Ask a poll question. Share a moment of friction, then reveal the decision and invite a reply.",
    "carousel",
    "Story",
  ],
  [
    "Contrarian post",
    "Name the usual advice. Explain the exception and when the advice still holds.",
    "idea",
    "Teach",
  ],
  [
    "Personal story",
    "Start inside a real scene. What changed your mind? End on the choice you make today.",
    "idea",
    "Story",
  ],
  [
    "Case study",
    "Show the baseline, the intervention and one verified outcome. Remove identifying details.",
    "carousel",
    "Story",
  ],
  [
    "Offer walkthrough",
    "Answer one buying objection, show the relevant part of the offer and suggest a clear next step.",
    "reel",
    "Teach",
  ],
  [
    "Newsletter",
    "Open with a reader question. Develop a firsthand example and give one exercise for this week.",
    "idea",
    "Teach",
  ],
  [
    "Short demonstration",
    "Show a before and after. Film the step between them in close-up. End on the result.",
    "reel",
    "List",
  ],
  [
    "Long video outline",
    "Outline a cold open, the problem, a demonstration, a counterexample and a recap.",
    "idea",
    "List",
  ],
] as const;
export function repurpose(source: string) {
  const excerpts = transcriptHighlights(source, directions.length);
  return directions.map(([name, guide, kind, mode], i) => ({
    name,
    kind,
    mode,
    story: i === 2,
    brief: [
      excerpts[i % Math.max(1, excerpts.length)] || source.trim().slice(0, 400),
      name,
      guide,
    ].join("\n"),
  }));
}
