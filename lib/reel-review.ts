import { omitWord, type Settings, type Word } from "./edit";

const stop = /[.?!。？！…]["'”’)]?$/u;
// Only suggest real boundaries in the recording. Keep the ending the creator
// picked and allow a little room for the first consonant.
export function openings(words: Word[], end: number) {
  const picks: { at: number; text: string; reason: string; score: number }[] =
    [];
  const seen = new Set<string>();
  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1],
      first = words[i];
    if (first.start < 0.8 || end - first.start < 4) continue;
    if (!stop.test(prev.word) && first.start - prev.end < 0.42) continue;
    if (
      /^(and|also|it|that|they|this|because|so|he|she|um|uh|yeah)$/i.test(
        first.word,
      )
    )
      continue;
    const phrase: string[] = [];
    for (let j = i; j < words.length && phrase.length < 12; j++) {
      const w = words[j];
      if (
        w.end > end ||
        w.end - first.start > 6 ||
        (j > i && w.start - words[j - 1].end > 0.55)
      )
        break;
      phrase.push(w.word);
      if (stop.test(w.word)) break;
    }
    if (phrase.length < 3) continue;
    const key = phrase
      .slice(0, 5)
      .join(" ")
      .toLowerCase()
      .replace(/[^\p{L}\p{N} ]/gu, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const text = phrase.join(" ");
    const question =
      /[?？]/.test(text) ||
      /^(how|why|what|when|can|would|do|did)\b/i.test(text);
    const detail = /\d/.test(text);
    const turn =
      /\b(mistake|instead|never|until|stopped|learned|changed)\b/i.test(text);
    if (!question && !detail && !turn) continue;
    picks.push({
      at: Math.max(prev.end, first.start - 0.08),
      text: text + (stop.test(text) ? "" : "…"),
      reason: question
        ? "Opens with a question"
        : detail
          ? "Leads with a number"
          : "Starts with a change or lesson",
      score:
        Number(question) * 3 +
        Number(detail) * 2 +
        Number(turn) * 2 +
        Number(stop.test(text)),
    });
  }
  return picks.sort((a, b) => b.score - a.score || a.at - b.at).slice(0, 3);
}
export function reviewCut(words: Word[], duration: number, s: Settings) {
  const notes: string[] = [];
  const kept = words.filter((w) => !omitWord(w, s.fillers));
  const limit = s.limit * s.speed;
  if (!kept.length) {
    if (words.length)
      notes.push(
        "All timed words are marked for removal. Restore the words you want to hear.",
      );
    else
      notes.push(
        "No timed transcript. Listen for clipped words at the start and end.",
      );
  } else {
    if (!s.silence && kept[0].start / s.speed > 1.5)
      notes.push(
        "Speech starts " +
          (kept[0].start / s.speed).toFixed(1) +
          "s in. Check whether the opening needs that much space.",
      );
    if (!s.silence && kept.length === words.length && limit < duration) {
      const next = kept.findIndex((w) => w.end > limit + 0.001);
      if (
        next >= 0 &&
        (kept[next].start < limit ||
          next === 0 ||
          !stop.test(kept[next - 1].word))
      )
        notes.push(
          "The time limit may cut a thought short. Listen to the last sentence or raise the limit.",
        );
    }
    for (let i = 0; i + 7 < kept.length; i++) {
      if (kept[i + 7].end - kept[i].start < 2 * s.speed) {
        notes.push(
          "Eight words in under two seconds near " +
            kept[i].start.toFixed(1) +
            "s in the source. Try a slower pace.",
        );
        break;
      }
    }
  }
  if (duration > limit && (s.silence || words.length !== kept.length))
    notes.push(
      "Cleanup changes the timing. Preview the ending against your " +
        s.limit +
        "s limit.",
    );
  return notes;
}
