import type { Draft } from "./ai/model";
import { affinity } from "./editorial-lab";
const simplify = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function sameOpening(a: string, b: string) {
  const x = simplify(a),
    y = simplify(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const shared = affinity(x, y);
  return (
    shared.common.length >= 4 &&
    shared.score >= 0.86 &&
    x.split(" ").slice(0, 2).join(" ") === y.split(" ").slice(0, 2).join(" ")
  );
}
export function styleReview(d: Draft, prior: string[] = [], fixed?: string) {
  const findings: { line: number; advice: string }[] = [];
  const openers = d.variants;
  if (
    openers.some((s, i) => openers.slice(0, i).some((o) => sameOpening(s, o)))
  )
    findings.push({
      line: 0,
      advice:
        "Write three different openings. Try a scene, a question and a concrete demonstration.",
    });
  if (!fixed && prior.some((o) => sameOpening(o, d.lines[0])))
    findings.push({
      line: 0,
      advice: "Use a fresh opening. This one repeats an earlier draft.",
    });
  const seen = new Map<string, number>();
  [...d.lines, d.caption].forEach((s, i) => {
    if (!i && fixed) return;
    if (
      /\b(?:unlock your (?:full )?potential|in today['’]s (?:fast[- ]paced|digital) world|elevate your game|let['’]s dive (?:right )?in|here['’]s the kicker|game[- ]changer|secret sauce)\b/i.test(
        s,
      )
    )
      findings.push({
        line: i,
        advice: "Replace the stock introduction with an observable detail.",
      });
    if (i === d.lines.length) return;
    const start = simplify(s).split(" ").slice(0, 3);
    if (start.length === 3) {
      const key = start.join(" ");
      seen.set(key, (seen.get(key) ?? 0) + 1);
      if (seen.get(key) === 3 && d.mode !== "List")
        findings.push({
          line: i,
          advice:
            "Three lines begin the same way. Vary the sentence structure.",
        });
    }
  });
  return findings;
}
export function unsupportedExperience(copy: string[], source: string) {
  const claims =
    /\b(?:I|we)\s+(?:once\s+)?(?:lost my job|quit my job|hit rock bottom|went bankrupt|paid off|earned|doubled|tripled|sold out|made my first|signed my first|was diagnosed|grew my|grew our|won my first)\b/gi;
  const supported = simplify(source);
  return copy.some((text) =>
    [...text.matchAll(claims)].some(
      (match) => !supported.includes(simplify(match[0])),
    ),
  );
}
