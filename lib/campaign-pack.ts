import { storyBeats } from "./spoken-evidence";
export type Segment = { start: number; length: number; text: string };
export const kinds = [
  "Reel",
  "Carousel",
  "Post",
  "Newsletter",
  "Story",
  "Conversation",
  "Promotion",
] as const;
type Kind = (typeof kinds)[number];
export type Adaptation = {
  kind: Kind;
  body: string;
  source: number[];
  date: string;
  approved: boolean;
};
const days = (iso: string, n: number) =>
  new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
export const timecode = (seconds: number) =>
  new Date(Math.floor(seconds) * 1000).toISOString().slice(11, 19);
function sentences(text: string) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?。！？])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}
export function campaignPack(
  clips: Segment[],
  start: string,
  balanced = false,
) {
  const items: Adaptation[] = [];
  const seen = new Set<string>();
  const usable = clips
    .map((clip, i) => ({ i, lines: sentences(clip.text) }))
    .filter(({ lines }) => {
      const key = lines
        .join(" ")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ");
      if (key.trim().length < 8 || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20);
  function add(kind: Kind, body: string, source: number[]) {
    items.push({
      kind,
      body,
      source,
      date: days(start, items.length),
      approved: false,
    });
  }
  for (const [j, { i, lines }] of usable.entries()) {
    const { first, question, opener } = storyBeats(lines);
    const copy = opener && lines.length > 1 ? lines.slice(1) : lines;
    add("Reel", lines.join(" "), [i]);
    if (j < 15 && first.text.length <= 210) {
      const pair =
        question &&
        first.index === question.index + 1 &&
        first.text.length + question.text.length <= 205;
      add("Story", pair ? question.text + "\n\n" + first.text : first.text, [
        i,
      ]);
    }
    if (j < 10 && copy.length >= 2) add("Post", copy.join("\n\n"), [i]);
  }
  // Keep excerpts chronological within a deck. Never invent a quote for missing footage.
  const chronological = usable
    .slice()
    .sort((a, b) => clips[a.i].start - clips[b.i].start);
  for (let j = 0; j < chronological.length && j < 20; j += 4) {
    const group = chronological.slice(j, j + 4);
    const slides = group
      .flatMap((c) => c.lines)
      .filter((line) => line.length <= 240)
      .slice(0, 9);
    if (slides.length >= 5)
      add(
        "Carousel",
        slides.map((s, i) => i + 1 + " · " + s).join("\n\n"),
        group.map((c) => c.i),
      );
  }
  const perLetter = balanced
    ? Math.min(6, Math.max(2, Math.ceil(chronological.length / 3)))
    : 6;
  for (
    let j = 0;
    j < chronological.length && j < perLetter * 3;
    j += perLetter
  ) {
    const group = chronological.slice(j, j + perLetter);
    if (group.length < 2) break;
    const subject = storyBeats(group[0].lines).first.text;
    add(
      "Newsletter",
      [
        "Subject · " +
          (subject.length > 90 ? subject.slice(0, 87) + "…" : subject),
        ...group.map((c) => c.lines.join(" ")),
      ].join("\n\n"),
      group.map((c) => c.i),
    );
  }
  return items;
}
export function packFiles(
  items: Adaptation[],
  clips: Segment[],
  plan?: import("./campaign-plan").Strategy,
  voice = false,
) {
  const encoder = new TextEncoder();
  const files: Record<string, Uint8Array> = {};
  const schedule = items
    .filter(
      (item) =>
        item.approved &&
        item.body.trim() &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.date),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((item, i) => {
      const name =
        item.date +
        "-" +
        String(i + 1).padStart(2, "0") +
        "-" +
        item.kind +
        ".txt";
      const ranges = item.source.map((n) =>
        voice
          ? "Passage " + (n + 1)
          : timecode(clips[n].start) +
            "–" +
            timecode(clips[n].start + clips[n].length),
      );
      files[name] = encoder.encode(item.body);
      return [
        item.date,
        item.kind,
        name,
        ranges.join(" / "),
        ...(plan
          ? [item.kind === "Promotion" ? "Sell" : plan.intent, plan.platform]
          : []),
      ].join(",");
    });
  if (schedule.length)
    files["schedule.csv"] = encoder.encode(
      [
        (voice
          ? "Date,Format,File,Source passages"
          : "Date,Format,File,Source timecodes") +
          (plan ? ",Objective,Adaptation platform" : ""),
        ...schedule,
      ].join("\r\n"),
    );
  return files;
}
