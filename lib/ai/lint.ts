const forbidden =
  /[!—]|\b(?:here['’]s the thing|let that sink in|in a world where|this is your sign|game[ -]changer|level up|trust the process|you['’]ve got this|unlock your|journey|tapestry|navigate)\b/i;
const reversal =
  /\b(?:not|\w+n['’]t)\b.{1,130}?(?:[,;:.]|\bbut\b)\s*(?:rather|instead|but|it(?:['’]s| is)|(?:you|they)(?:['’]re| are)|this is|that['’]s|we are|i am|he is|she is|the real)\b/i;
export function lint(text: string) {
  const copy = text.normalize("NFKC").replace(/\s+/g, " ");
  const match = copy.match(forbidden);
  if (match) return "Replace “" + match[0] + "” before saving.";
  if (reversal.test(copy))
    return "State the point directly without a negation reversal.";
  let run = 0;
  for (const sentence of text.split(/[.?!\n]+/)) {
    if (!sentence.trim()) continue;
    run = /^\s*["“]?you\b/i.test(sentence) ? run + 1 : 0;
    if (run > 2)
      return "Vary the opening after two sentences starting with You.";
  }
  return "";
}
