// Keep quoted material intact. These cues rank excerpts, never generate facts.
const setup =
  /^(?:hey (?:guys|everyone|there)|welcome (?:back|to)|thanks for (?:watching|joining)|so (?:anyway|yeah)|let me introduce|in (?:this|today.s) video)\b/i;
const detail =
  /\d|\b(?:minutes?|hours?|days?|weeks?|yesterday|today|last night|first time)\b/i;
const turn =
  /\b(?:because|but|instead|until|changed|realized|learned|learnt|failed|solved|turned out|finally)\b/i;
const action =
  /^(?:try|move|start|open|record|use|take|set|place|write|compare|check|save|cut|add|remove|listen|look|watch)\b/i;
export function storyBeats(lines: string[]) {
  const candidates = lines.map((text, index) => {
    const question = /[?？][”"’)]?$/.test(text);
    const complete = /[.!?。！？][”"’)]?$/.test(text);
    const score =
      Number(complete) +
      Number(detail.test(text)) * 2 +
      Number(turn.test(text)) * 2 +
      Number(action.test(text)) * 2 +
      Number(question) +
      (text.length >= 15 && text.length <= 100 ? 1 : 0) -
      (setup.test(text) ? 10 : 0);
    return { text, index, score, question };
  });
  const ranked = candidates
    .filter((c) => c.text.length <= 210 && c.text.length >= 8)
    .sort((a, b) => b.score - a.score);
  const first =
    ranked.find((c) => c.score > 0 && !c.question) ??
    ranked[0] ??
    candidates[0];
  const question = ranked.find((c) => c.question && c.score > 0);
  return { first, question, opener: setup.test(lines[0]) };
}
export function arc(
  text: string,
  ending: string,
  words: number,
  seconds: number,
) {
  const intro = setup.test(text);
  const payoff =
    turn.test(ending) || action.test(ending) || detail.test(ending);
  const unresolved = /[?？][”"’)]?$/.test(ending);
  const rushed = words > seconds * 3.5;
  const answered = /[?？]/.test(text) && !unresolved && payoff;
  const detailFirst = detail.test(text) || action.test(text);
  const score =
    Number(detailFirst) * 0.45 +
    Number(payoff && !unresolved) * 0.45 +
    Number(answered) * 0.35 -
    Number(intro) * 1.25 -
    Number(rushed) * 0.7 -
    Number(unresolved) * 0.35;
  const note = intro
    ? "Trim the greeting before the main point."
    : rushed
      ? "Fast delivery. Check subtitle reading time."
      : answered
        ? "Opening question followed by a specific detail or turning point."
        : detailFirst && payoff && !unresolved
          ? "A concrete opening and a distinct closing detail."
          : undefined;
  return { score, note };
}
