import { openingIssue } from "./creative-transfer";

// Store the original with the alternatives so switching and reopening a
// saved draft never removes a choice. Ignore punctuation-only variations.
export function distinctHooks(lines: string[]) {
  const seen = new Set<string>();
  return lines
    .map((s) => s.trim())
    .filter((line) => {
      const key = line
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, "");
      if (!key || seen.has(key) || openingIssue(line)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3);
}
export function draftHooks(first: string, variants: string[]) {
  const topic = first
    .split(/\s+/)
    .slice(0, 6)
    .join(" ")
    .replace(/[.?!]+$/, "");
  return distinctHooks([
    first,
    ...variants,
    "What would you try first?",
    "A closer look at “" + topic + "”",
    "Where would you start?",
    "One detail worth a second look.",
  ]);
}
