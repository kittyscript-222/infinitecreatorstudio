import { omitWord, type Word } from "./edit";

function normalize(text: string) {
  return text.trim().replace(/\s+/gu, " ").normalize("NFC").toLowerCase();
}

// A match must fit one timed entry. Preserve punctuation outside the correction.
export function captionMatches(words: Word[], query: string) {
  const target = normalize(query);
  const matches = new Map<number, { prefix: string; suffix: string }>();
  if (!target) return matches;
  words.forEach(({ word }, index) => {
    if (normalize(word) === target) {
      matches.set(index, { prefix: "", suffix: "" });
      return;
    }
    const prefix = word.match(/^[“‘"'(\[«]+/u)?.[0] ?? "";
    const suffix = word.match(/[”’"')\]».,!?:;…。，！？]+$/u)?.[0] ?? "";
    if (
      normalize(word.slice(prefix.length, word.length - suffix.length)) ===
      target
    )
      matches.set(index, { prefix, suffix });
  });
  return matches;
}

export function replaceCaptions(
  words: Word[],
  matches: ReturnType<typeof captionMatches>,
  replacement: string,
  fillers: boolean,
) {
  const value = replacement.trim().replace(/\s+/gu, " ");
  if (!value || !matches.size) return;
  const next = words.slice();
  for (const [index, { prefix, suffix }] of matches) {
    const old = words[index];
    const word = prefix + value + suffix;
    if (word.length > 100) return;
    const updated = { ...old, word };
    // Correcting text must never silently change the audio or video edit.
    if (omitWord(old, fillers) !== omitWord(updated, fillers))
      updated.decision = omitWord(old, fillers) ? "cut" : "keep";
    next[index] = updated;
  }
  return next;
}
