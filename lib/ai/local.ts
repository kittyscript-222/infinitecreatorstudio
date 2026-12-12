import type { Profile } from "../brand";
import type { Copy, Draft, RequestData } from "./model";
const short = (s: string, n: number) =>
  s
    .replace(/[.?!]+$/, "")
    .trim()
    .split(/\s+/)
    .slice(0, n)
    .join(" ");
export function localDraft(
  r: RequestData,
  p: Profile,
  offer?: string,
  example?: string,
  source?: Draft,
): Copy {
  const topic = short(r.topic.split(/[.\n]/)[0] || r.topic, 5).slice(0, 65);
  const reader = short(
    p.audienceName || p.audienceSummary || "your reader",
    12,
  );
  const challenge = p.audiencePain ? short(p.audiencePain, 16) : "";
  const goal = short(p.audienceDesire || "make room for what matters", 14);
  const variants = [
    topic + " in practice",
    topic + " in three small steps",
    "A closer look at “" + topic + "”",
  ];
  const hook =
    r.topic.split(/\s+/).length <= 11 && r.topic.length <= 100
      ? r.topic
      : variants[r.mode === "Story" ? 2 : r.mode === "List" ? 1 : 0];
  const cta =
    r.intent === "Sell" && offer
      ? "Message me about " + short(offer, 12) + "."
      : r.intent === "Brand"
        ? "Which part sounds familiar? Send me your story."
        : "Save this for the next time you want to " + goal + ".";
  const opening = challenge
    ? "“" + challenge + "”"
    : "When did you last put this off? Picture the moment you decided to wait.";
  const detail = p.storyMoments?.split("\n")[0] || p.storyOrigin;
  const body = [
    r.mode === "Story" && detail ? short(detail, 24) : opening,
    "Start with one moment you can change. Write down what happens just before it.",
    p.audienceTried
      ? "Already tried " +
        short(p.audienceTried, 12) +
        "? Pick the part you could repeat on a busy day."
      : "Circle the smallest part of the task. Give it ten minutes.",
    "Put ten minutes on your calendar tomorrow. Label the block “" +
      topic +
      "”.",
    "At the end, ask yourself what made it easier to " + goal + ".",
    "Keep what worked. Change just one thing for your next attempt.",
    "Write down the difference while you still remember it.",
    "Share the plan with someone who can check in next week.",
  ];
  if (source?.kind === "idea" && source.lines[0] === r.topic) {
    body.splice(0, 4, ...source.lines.slice(1, 5));
  }
  const lines = [
    hook,
    ...body.slice(
      0,
      r.kind === "carousel" ? r.count - 2 : r.kind === "reel" ? 3 : 4,
    ),
    cta,
  ];
  const count = (p.voiceSamples || "")
    .split(/\n+/)
    .filter((x) => x.toLowerCase().includes(topic.toLowerCase())).length;
  if (r.kind === "trend")
    return {
      lines: [hook, ...variants.slice(1)],
      variants,
      angle: "Research prompt for " + reader,
      caption:
        count +
        " imported lines mention “" +
        topic +
        "”. Compare recent posts on " +
        r.platform +
        " and check whether the format is gaining attention before using it.",
    };
  if (r.kind === "carousel" && p.aboutEnabled && p.aboutHeadline && p.aboutBody)
    lines[lines.length - 2] = short(
      p.aboutHeadline + "\n" + p.aboutBody,
      30,
    ).slice(0, 240);
  if (example && example.length < 85 && example.split(/\s+/).length < 12)
    variants[2] = example;
  return {
    lines,
    variants,
    angle:
      "A " +
      r.mode.toLowerCase() +
      " draft for " +
      reader +
      ". It connects a familiar moment to one action.",
    caption: [hook, opening, cta].join("\n\n"),
  };
}
