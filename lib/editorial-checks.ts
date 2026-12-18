import { testimonial } from "./writing-rules";
import type { Draft } from "./ai/model";
const words = (text: string) =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const generic =
  /\b(?:in today['’]s fast.paced world|unleash your potential|here['’]s what nobody tells you|ready to transform|take (?:\w+ ){1,4}to the next level|secret sauce|skyrocket your|change your life forever|magic bullet)\b/i;
// Keep unit, scale and sign attached. A $5 example cannot support $5m.
const number = "\\d+(?:,\\d{3})*(?:\\.\\d+)?";
const scale = "(?:[ \\t]*(?:[km]\\b|million\\b|thousand\\b|billion\\b))?";
const evidence = new RegExp(
  "[+−-]?(?:[£€$][ \\t]*[+−-]?" +
    number +
    scale +
    "|" +
    number +
    scale +
    "[ \\t]*(?:%|percent\\b|x\\b|×|followers\\b|clients\\b|subscribers\\b|views\\b|bookings\\b|customers\\b|sales\\b|orders\\b))",
  "gi",
);
import { unsupportedExperience } from "./editorial-standards";
function figures(text: string) {
  return (text.match(evidence) ?? []).map((v) =>
    v
      .toLowerCase()
      .replace(/[,\s]/g, "")
      .replace("percent", "%")
      .replace("×", "x")
      .replace("−", "-")
      .replace("thousand", "k")
      .replace("million", "m"),
  );
}
export function editorialChecks(
  d: Pick<
    Draft,
    "lines" | "kind" | "caption" | "intent" | "topic" | "duration"
  >,
) {
  const items: {
    line: number;
    area: string;
    advice: string;
    revise: boolean;
  }[] = [];
  const add = (line: number, area: string, advice: string, revise = false) =>
    items.push({ line, area, advice, revise });
  const normalized = d.lines.map((s) => words(s).join(" "));
  const seen = new Set<string>();
  d.lines.forEach((text, i) => {
    const value = normalized[i];
    if (value && seen.has(value))
      add(
        i,
        "Originality",
        "Replace the repeated line with a specific next step or example.",
        true,
      );
    seen.add(value);
    if (
      i === 0 &&
      /^(?:hello everyone|hey guys|welcome back|today (?:i|we)(?: will|['’]ll|['’]re going to))\b/i.test(
        text,
      )
    )
      add(
        i,
        "Opening",
        "Start at the moment something changes. Cut the introduction.",
        true,
      );
    if (
      i >= 2 &&
      words(text).length > 4 &&
      words(text).slice(0, 3).join(" ") ===
        words(d.lines[i - 1])
          .slice(0, 3)
          .join(" ") &&
      words(text).slice(0, 3).join(" ") ===
        words(d.lines[i - 2])
          .slice(0, 3)
          .join(" ")
    )
      add(
        i,
        "Rhythm",
        "Three lines start the same way. Vary the sentence structure.",
      );
    if (d.kind === "carousel" && words(text).length > 30)
      add(
        i,
        "Readability",
        "Give this slide one main point. Move the detail to your caption.",
      );
  });
  if (d.kind === "reel" && words(d.lines.join(" ")).length > d.duration * 2.9) {
    const longest = d.lines.reduce(
      (best, v, i) =>
        words(v).length > words(d.lines[best]).length ? i : best,
      0,
    );
    add(
      longest,
      "Delivery",
      "This script needs over 174 words a minute. Shorten the longest beat or allow more time.",
    );
  }
  const all = [...d.lines, d.caption];
  const cliché = all.findIndex((s) => generic.test(s));
  if (cliché >= 0)
    add(
      cliché,
      "Voice",
      "Replace the stock phrase with a detail from the source.",
      true,
    );
  const claim = all.findIndex(
    (s) =>
      figures(s).length ||
      /\b(?:guaranteed results|my client said|our customers say|i doubled|we tripled)\b/i.test(
        s,
      ),
  );
  if (claim >= 0)
    add(
      claim,
      "Evidence",
      "Verify this number or firsthand claim against the original source before publishing.",
    );
  const close = d.lines.at(-1) ?? "";
  if (
    new Set(
      close
        .toLowerCase()
        .match(/\b(?:book|follow|subscribe|save|comment|share|dm|buy)\b/g),
    ).size >= 3
  )
    add(
      d.lines.length - 1,
      "Next step",
      "Keep one main request so readers know what to do first.",
      true,
    );
  else if (
    d.intent === "Sell" &&
    !/\b(?:book|visit|join|reply|email|link|comment|message|dm|apply|buy|order|start|try|shop|schedule|sign up)\b/i.test(
      close + " " + d.caption,
    )
  )
    add(
      d.lines.length - 1,
      "Offer",
      "Give an interested reader a clear next step.",
    );
  return items;
}
// Use only supplied facts as evidence. Past writing examples are style samples.
export function reviewGenerated(d: Draft, context: unknown, fixed?: string) {
  const data = context as {
    approvedSources?: { text: string; category?: string }[];
    offer?: { price?: number; details?: string; currency?: string };
    brandNotes?: { stories?: string };
    outline?: unknown;
    brand?: Record<string, unknown>;
  } | null;
  const sources = [
    d.topic,
    fixed,
    JSON.stringify(data?.outline),
    data?.brandNotes?.stories,
    ...[
      "offerSummary",
      "aboutHeadline",
      "aboutBody",
      "storyOrigin",
      "storyMoments",
      "storyDetails",
    ].map((k) => data?.brand?.[k]),
    data?.offer?.details,
    ...(data?.approvedSources ?? []).map((s) => s.text),
  ].join("\n");
  const approved =
    data?.approvedSources
      ?.filter((s) => s.category === "Approved testimonial")
      .map((s) => s.text.normalize("NFKC").replace(/\s+/g, " ")) ?? [];
  for (const text of [...d.lines, d.caption, ...d.variants]) {
    if (!testimonial.test(text)) continue;
    const quotes = Array.from(text.matchAll(/["“]([^"”\n]+)["”]/g), (m) =>
      m[1].normalize("NFKC").replace(/\s+/g, " ").trim(),
    );
    if (
      !quotes.length ||
      quotes.some((q) => q.length < 8 || !approved.some((s) => s.includes(q)))
    )
      return "Remove unsourced customer attributions. Only quote exact words from an approved testimonial.";
  }
  if (unsupportedExperience([...d.lines, d.caption, ...d.variants], sources))
    return "Remove unsourced personal milestones. Demonstrate the process or ask the creator for an example.";
  const known = new Set(figures(sources));
  const claims = figures([...d.lines, d.caption, ...d.variants].join("\n"));
  if (
    claims.some(
      (v) =>
        !known.has(v) &&
        !(
          v[0] ===
            ({ GBP: "£", EUR: "€", USD: "$" } as Record<string, string>)[
              data?.offer?.currency ?? "USD"
            ] && Number(v.slice(1)) === data?.offer?.price
        ),
    )
  )
    return "Remove unsourced figures and prices. Use only exact figures supported by the brief or offer.";
  const issues = editorialChecks(d).filter(
    (i) => i.revise && !(fixed && i.line === 0),
  );
  return issues
    .slice(0, 3)
    .map(
      (i) =>
        (i.line === d.lines.length ? "Caption" : "Line " + (i.line + 1)) +
        ". " +
        i.advice,
    )
    .join(" ");
}
