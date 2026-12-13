import type { Word } from "./edit";
import type { parseRetakes } from "./retakes";

// Adjacent matching phrases only. Protect the second take, manual choices,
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
      result.push({ first: i, last: i + n - 1, reason: "repeated take" });
      i += 2 * n - 1;
      break;
    }
  }
  return result;
}
