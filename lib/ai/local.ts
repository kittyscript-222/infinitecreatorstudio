import { starters } from "../post-ideas";
import { directions } from "../repurpose";
import { angles, journey } from "../director";
import type { CustomerAnswers } from "../customers";
import { spokenSlides } from "./spoken";
import { radarExample } from "../radar-topics";
import type { Profile } from "../brand";
import type { Copy, Draft, RequestData } from "./model";
const short = (s: string, n: number) =>
  s
    .replace(/[.?!]+$/, "")
    .trim()
    .split(/\s+/)
    .slice(0, n)
    .join(" ");
export class OutlineTooLong extends Error {}

// Keep the opening and closing separate. Reflow the body at sentence or
// word boundaries only if the new format has fewer available frames.
export function fitOutline(body: string[], slots: number) {
  if (body.length <= slots) return body;
  const frames = spokenSlides(body.join(" "), slots, false);
  if (!frames) throw new OutlineTooLong();
  return frames;
}

export function localDraft(
  r: RequestData,
  p: Profile,
  offer?: string,
  example?: string,
  source?: Draft,
  customer?: CustomerAnswers,
): Copy {
  const starter = starters.find((x) => x.id === r.starterId);
  if (starter && (r.kind === "carousel" || r.kind === "reel")) {
    const [a, b, c, d] = starter.beats;
    const lines = [starter.hooks[0], a, b, c, d, starter.close];
    if (r.kind === "reel") lines.splice(3, 2, c + " " + d);
    else if (p.aboutEnabled && p.aboutHeadline && p.aboutBody)
      lines.splice(
        -1,
        0,
        short(p.aboutHeadline + " " + p.aboutBody, 30).slice(0, 240),
      );
    return {
      lines,
      caption: [starter.hooks[0], starter.beats.join(" "), starter.close].join(
        "\n\n",
      ),
      angle: starter.detail,
      variants: starter.hooks,
    };
  }
  const topic = short(r.topic.split(/[.\n]/)[0] || r.topic, 5).slice(0, 65);
  if (
    r.starterId === "follow-up" &&
    (r.kind === "carousel" || r.kind === "reel")
  ) {
    const first = "What comes after “" + topic + "”?";
    const beats = [
      "Pick one part of the process you can repeat this week.",
      "Write down where you usually get stuck.",
      "Make that step smaller. If an hour feels impossible, try ten minutes.",
      "Afterward, record what helped and what still needs to change.",
    ];
    const close = "Save this checklist for your next attempt.";
    const lines = [first, ...beats, close];
    if (r.kind === "reel") lines.splice(1, 2, beats.slice(0, 2).join(" "));
    return {
      lines,
      caption: [first, ...beats, close].join("\n\n"),
      variants: [
        first,
        "Your next step with “" + topic + "”",
        "Where does “" + topic + "” get difficult?",
      ],
      angle: "A practical follow-up to your earlier post.",
    };
  }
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
  let cta =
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
  const format = r.formatId && radarExample(r.formatId, p.pillars);
  if (format && (r.kind === "idea" || r.kind === "carousel")) {
    body.splice(
      0,
      4,
      format.description,
      format.why,
      format.note,
      "How would you try this in your own work?",
    );
    variants.splice(0, 3, ...format.hooks);
  }
  let first = hook;
  if (
    r.weekIndex !== undefined &&
    (r.kind === "reel" || r.kind === "carousel")
  ) {
    const [, angle, ...excerpt] = r.topic.split("\n");
    const stage = journey.find((item) => angle?.startsWith(item.phase + " · "));
    const [prefix, step, question] = stage
      ? [stage.prefix, stage.step, stage.question]
      : [
          [
            "Where to start with",
            "Choose one thing you can finish today.",
            "How will you know the first step worked?",
          ],
          [
            "A checklist for",
            "List what has to happen before you begin.",
            "Which step would you forget on a busy day?",
          ],
          [
            "A different way to approach",
            "Think back to the last time you changed your mind.",
            "What did you notice that made the difference?",
          ],
          [
            "A common question about",
            "Put the question in the words you actually use.",
            "What would a useful answer let you do today?",
          ],
          [
            "One mistake to avoid with",
            "Find the first moment the process goes off track.",
            "What can you change before trying again?",
          ],
          [
            "Two ways to approach",
            "Compare the time and tools each option takes.",
            "Which option fits your week?",
          ],
          [
            r.intent === "Sell" ? "Who needs help with" : "A week of",
            "Look back at what you have tried so far.",
            "Which part still needs attention?",
          ],
        ][r.weekIndex];
    first =
      (r.campaignAngle === undefined ? prefix : angles[r.campaignAngle][0]) +
      " " +
      topic;
    const quote = excerpt.join(" ").trim();
    body.splice(
      0,
      3,
      r.campaignAngle === undefined ? step : angles[r.campaignAngle][1],
      quote
        ? short(quote, 28).slice(0, 220)
        : challenge || "Pick a real example from the last seven days.",
      question,
    );
    variants[0] = first;
    if (stage) variants[1] = question;
    else if (angle) variants[1] = short(angle, 10).slice(0, 150);
  }
  if (customer && !r.spoken && r.kind !== "trend") {
    const phrase = customer.language.split("\n")[0];
    const concern = r.intent === "Sell" && customer.objections[0];
    if (r.weekIndex !== undefined) {
      if (!r.topic.split("\n").slice(2).join(" ").trim()) body[1] = phrase;
      if (
        (r.campaignAngle !== undefined ||
          r.topic.split("\n")[1]?.startsWith("Objection · ")) &&
        concern
      ) {
        body[2] = concern.concern;
        body[3] = concern.answer;
      }
    } else if (!source || source.kind === "trend") {
      body[0] = phrase;
      if (concern) {
        body[1] = concern.concern;
        body[2] = concern.answer;
      } else if (!format) {
        body[1] =
          customer.problem === phrase
            ? "What would make a difference this week?"
            : customer.problem;
        body[2] = customer.desire;
      }
    }
  }
  if (r.focus && !source && !r.spoken && r.kind !== "trend") {
    // Reuse a complete opening when it fits. Keep longer hooks intact in the
    // caption instead of ending a generated sentence on an arbitrary word.
    const original = r.topic.trim().split("\n")[0];
    const subject = original.replace(/[.?!]+$/, "");
    const fits = (n: number) =>
      subject.length <= 135 && subject.split(/\s+/).length <= n;
    switch (r.focus) {
      case "opening":
        first = fits(7)
          ? subject + ". Where would you start?"
          : "What would you try first?";
        break;
      case "likes":
        first = p.audienceDesire
          ? short(goal, 10).slice(0, 200) + "."
          : fits(7)
            ? "A ten-minute plan for “" + subject + "”"
            : "One small change you can try in ten minutes.";
        break;
      case "shares":
        first =
          p.audienceName &&
          reader.split(/\s+/).length <= 7 &&
          reader.length <= 130
            ? "For " + reader + " planning ahead"
            : fits(7)
              ? "For anyone working on “" + subject + "”"
              : "Know someone who could use this today?";
        break;
      case "comments": {
        const question = "What surprised you the first time you tried this?";
        if (r.intent === "Sell" && offer) cta = question + " " + cta;
        else cta = question;
        break;
      }
      case "saves":
        first = fits(8)
          ? "Your checklist for “" + subject + "”"
          : "Three things to check before you start.";
        for (let i = 0; i < 3; i++) body[i] = i + 1 + ". " + body[i];
        break;
    }
  }
  const lines = [
    first,
    ...body.slice(
      0,
      r.kind === "carousel" ? r.count - 2 : r.kind === "reel" ? 3 : 4,
    ),
    cta,
  ];
  const about =
    r.kind === "carousel" && p.aboutEnabled && p.aboutHeadline && p.aboutBody;
  if (r.direction !== undefined && r.kind !== "trend") {
    const [name, guide] = directions[r.direction];
    const [excerpt, ...rest] = r.topic.split("\n");
    const parts =
      rest
        .filter((s) => s.trim() && s !== name)
        .join(" ")
        .trim() || guide;
    const prompts = parts.split(/(?<=[!?\.])\s+/u).filter(Boolean);
    first = short(excerpt || topic, 10).slice(0, 135);
    lines[0] = first;
    const pieces = [...prompts, ...(source?.lines.slice(1, -1) ?? []), ...body];
    for (let i = 1; i < lines.length - 1; i++)
      lines[i] = pieces[i - 1].slice(0, 240);
    variants[0] = short(name + " · " + topic, 10).slice(0, 150);
  } else if (r.spoken && r.kind !== "trend") {
    const slides = spokenSlides(r.topic, lines.length - (about ? 2 : 1));
    if (!slides) throw new OutlineTooLong();
    lines.splice(0, slides.length, ...slides);
    first = lines[0];
  } else if (source && source.kind !== "trend" && r.kind !== "trend") {
    // Radar examples contain a final talking point instead of a call to action.
    const outline = source.lines.slice(1, source.radarKey ? undefined : -1);
    const adapted = fitOutline(outline, lines.length - (about ? 3 : 2));
    lines.splice(1, adapted.length, ...adapted);
    if (
      !source.radarKey &&
      source.intent === r.intent &&
      source.offerId === r.offerId
    )
      lines[lines.length - 1] = source.lines.at(-1)!;
  }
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
    caption: [
      first,
      ...(r.focus &&
      !r.spoken &&
      !source &&
      !first.includes(r.topic.trim().replace(/[.?!]+$/, ""))
        ? [r.topic.split("\n")[0].slice(0, 240)]
        : []),
      r.direction !== undefined || r.spoken || source || customer || r.focus
        ? lines.slice(1, 4).join(" ")
        : r.weekIndex === undefined && !format
          ? opening
          : body.slice(0, 3).join(" "),
      lines.at(-1)!,
    ].join("\n\n"),
  };
}
