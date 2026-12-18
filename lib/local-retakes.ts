import type { Word } from "./edit";
import type { parseRetakes } from "./retakes";

// Adjacent matching phrases only. Protect manual choices,
// long pauses, and single-word emphasis. Leave every decision to the editor.
export function localRetakes(words: Word[]): ReturnType<typeof parseRetakes> {
  const tokens = words.map((w) =>
    w.word
      .normalize("NFC")
      .toLowerCase()
      .replace(/^[\s“"‘«]+|[\s”"’».,!?;:…]+$/gu, ""),
  );
  const result: ReturnType<typeof parseRetakes> = [];
  for (let i = 0; i + 3 < words.length && result.length < 12; i++) {
    if (words[i].decision || !tokens[i]) continue;
    for (
      let n = Math.min(16, Math.floor((words.length - i) / 2));
      n >= 2;
      n--
    ) {
      if (tokens[i] !== tokens[i + n]) continue;
      const phrase = tokens.slice(i, i + n);
      if (
        new Set(phrase).size < 2 ||
        !phrase.every((token, j) => token && token === tokens[i + n + j])
      )
        continue;
      if (
        words
          .slice(i, i + 2 * n)
          .some(
            (w, j) =>
              w.decision || (j > 0 && w.start - words[i + j - 1].end > 2),
          )
      )
        continue;
      // Prefer the later take unless it has a clear mid-phrase stall.
      // Retain the later take when its final word leads into more speech.
      const stall = (start: number) =>
        words
          .slice(start + 1, start + n)
          .reduce(
            (gap, w, k) => Math.max(gap, w.start - words[start + k].end),
            0,
          );
      const keepEarlier =
        n >= 3 &&
        /[.!?]$/.test(words[i + n - 1].word) &&
        /[.!?]$/.test(words[i + 2 * n - 1].word) &&
        stall(i + n) > stall(i) + 0.65;
      const first = keepEarlier ? i + n : i;
      result.push({ first, last: first + n - 1, reason: "repeated take" });
      i += 2 * n - 1;
      break;
    }
  }
  return result;
}
