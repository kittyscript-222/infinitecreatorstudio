import { arrange, type Strategy } from "./campaign-plan";
import { type Adaptation, type Segment } from "./campaign-pack";
import { overlaps } from "./creative-review";

// Text imports have no reliable audio clock. Ordinals are the source of truth.
export function passages(text: string): Segment[] {
  const parts = text
    .trim()
    .split(/(?<=[.!?。！？])\s+|\n+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  for (const line of parts) {
    const words = line.split(/\s+/u);
    if (words.length <= 45) {
      chunks.push(line);
      continue;
    }
    for (let i = 0; i < words.length; i += 40)
      chunks.push(words.slice(i, i + 40).join(" "));
  }
  return chunks.map((text, i) => ({
    text,
    start: i,
    length: Math.max(1, text.split(/\s+/).length / 2.5),
  }));
}
export function voiceCampaign(
  clips: Segment[],
  date: string,
  plan: Strategy,
  offer?: string,
) {
  const items: Adaptation[] = [];
  const usable = clips.flatMap(({ text }, i) => (text.length > 6 ? [i] : []));
  const unique = usable.filter(
    (id, i) =>
      usable.findIndex(
        (n) => clips[n].text.toLowerCase() === clips[id].text.toLowerCase(),
      ) === i,
  );
  function add(kind: Adaptation["kind"], source: number[], body: string) {
    if (!body.trim() || !source.length) return;
    const group = items.filter((i) => i.kind === kind);
    if (
      overlaps([...group.map((i) => i.body), body]).some(
        (p) => p.second === group.length,
      )
    )
      return;
    items.push({ kind, body, date, approved: false, source });
  }
  const copy = (ids: number[]) => ids.map((i) => clips[i].text);
  // Distribute the narrative across the sequence. Never invent a missing story.
  const span = (index: number, count: number, max: number) => {
    const start = Math.floor((index * unique.length) / count);
    return unique.slice(
      start,
      Math.min(start + max, Math.ceil(((index + 1) * unique.length) / count)),
    );
  };
  // Give short, standalone moments to stories and questions. Reserve
  // beginnings for scripts, and avoid repeating them across formats.
  const used = new Set<number>();
  function moment(ids: number[], cue: RegExp) {
    const score = (n: number) =>
      (cue.test(clips[n].text) ? 4 : 0) +
      (clips[n].text.length < 180 ? 2 : 0) -
      (used.has(n) ? 10 : 0);
    const selected = ids.slice().sort((a, b) => score(b) - score(a))[0];
    used.add(selected);
    return selected;
  }
  for (let i = 0; i < Math.min(unique.length, 3); i++) {
    const ids = span(i, Math.min(unique.length, 3), 5);
    add("Reel", ids, copy(ids).join("\n\n"));
    used.add(ids[0]);
    const first = moment(
      ids,
      /[?？]|\b(ever|struggle|try|wonder|changed|mistake|why|wish)\b/i,
    );
    add(
      "Conversation",
      [first],
      clips[first].text +
        "\n\n" +
        [
          "Where have you run into this?",
          "What has worked for you?",
          "What would you try first?",
        ][i],
    );
  }
  const decks = Math.min(2, Math.floor(unique.length / 4));
  for (let i = 0; i < decks; i++) {
    const ids = span(i, decks, 6);
    add(
      "Carousel",
      ids,
      copy(ids)
        .map((line, k) => String(k + 1) + " · " + line)
        .join("\n\n"),
    );
  }
  const count = Math.min(5, unique.length);
  for (let i = 0; i < count; i++) {
    const id = moment(
      span(i, count, 8),
      /\b(yesterday|today|felt|finally|saw|learned|because|decided|morning|night)\b/i,
    );
    add("Story", [id], clips[id].text);
  }
  if (unique.length >= 3) {
    const ids = Array.from(
      { length: Math.min(unique.length, 6) },
      (_, i) =>
        unique[
          Math.round(
            (i * (unique.length - 1)) / (Math.min(unique.length, 6) - 1),
          )
        ],
    );
    add(
      "Newsletter",
      ids,
      "Subject · " +
        clips[ids[0]].text.slice(0, 88) +
        "\n\n" +
        copy(ids).join("\n\n"),
    );
  }
  if (offer && plan.intent === "Sell" && unique.length) {
    const id = unique[unique.length - 1];
    add(
      "Promotion",
      [id],
      clips[id].text +
        "\n\nWant help applying this? Ask me about " +
        offer +
        ".",
    );
  }
  return arrange(items, date, plan);
}
