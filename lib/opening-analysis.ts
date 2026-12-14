import { rate } from "./calendar";

type Result = Parameters<typeof rate>[0] & {
  id: string;
  title: string;
  format: string;
  sourceConnection?: string | null;
  external?: string | null;
};

const types = {
  question: {
    title: "Question",
    test: "A direct question invites an answer. Try a version that names a specific moment and compare comments per 1,000 reached.",
  },
  list: {
    title: "Numbered list",
    test: "A number sets an expectation for what readers will get. Keep the tips and try a benefit in place of the number. Compare saves per 1,000 reached.",
  },
  tutorial: {
    title: "How-to",
    test: "A how-to opening promises a practical result. Try showing that result in the first frame and compare saves per 1,000 reached.",
  },
  personal: {
    title: "First person",
    test: "This leads with the author’s perspective. Try opening the same story with the reader’s problem and compare shares per 1,000 reached.",
  },
};

function classify(title: string) {
  const line = title.trim().replace(/^[\s“‘"']+/u, "");
  if (!line || /^(?:Instagram )?post \d+$/i.test(line)) return null;
  if (/^[^.!?]{1,155}\?/.test(line)) return "question";
  if (/^(?:how to|how (?:I|we) )\b/i.test(line)) return "tutorial";
  if (
    /^(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten) (?:simple |easy |quick )?(?:steps?|ways?|rules?|lessons?|ideas?|tips?|signs?|reasons?|mistakes?|questions?|secrets?|habits?|things?|tools?|examples?|strategies|methods?)\b/i.test(
      line,
    )
  )
    return "list";
  if (/^(?:I|my|we|our)\b/i.test(line)) return "personal";
  return "other";
}

function scope(row: Result) {
  return (
    row.sourceConnection ??
    row.external?.match(/^recorded:(manual:[^:]+):/)?.[1] ??
    "workspace"
  );
}
function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return (
    (sorted[Math.floor((sorted.length - 1) / 2)] +
      sorted[Math.floor(sorted.length / 2)]) /
    2
  );
}

export function openingAnalysis(
  post: Result,
  rows: Result[],
  now = Date.now(),
) {
  const type = classify(post.title);
  if (!type || type === "other") return null;
  const same: number[] = [],
    other: number[] = [];
  for (const r of rows) {
    // Leave the current result out so it cannot supply its own evidence.
    if (
      r.id === post.id ||
      scope(r) !== scope(post) ||
      r.platform !== post.platform ||
      r.format !== post.format ||
      r.reach < 100 ||
      +r.published > now - 86400000
    )
      continue;
    const t = classify(r.title);
    if (t) (t === type ? same : other).push(rate(r));
  }
  const evidence =
    same.length >= 3 && other.length >= 3
      ? `Median engagement was ${median(same).toFixed(2)}% for ${same.length} other posts with this opening style and ${median(other).toFixed(2)}% for ${other.length} with different openings.`
      : null;
  return { ...types[type], evidence };
}
