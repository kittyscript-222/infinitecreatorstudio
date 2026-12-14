// Preserve the transcript in order. Prefer sentence boundaries, then pauses
// and word breaks. Reserve the final slide for the existing call to action.
export function spokenSlides(text: string, slots: number, opening = true) {
  let remaining = text.trim().replace(/\s+/g, " ");
  const slides: string[] = [];
  while (remaining && slides.length < slots) {
    const first = opening && slides.length === 0;
    const left = slots - slides.length;
    const minimum = Math.max(1, remaining.length - 241 * (left - 1));
    const words = [...remaining.matchAll(/\S+/g)];
    const sentences = words.filter((w) => /[.?!。？！]$/.test(w[0])).length;
    const max = Math.min(
      240,
      first && words.length > 11 ? words[11].index - 1 : remaining.length,
    );
    const target = Math.min(
      max,
      Math.max(first ? 35 : 60, remaining.length / left),
    );
    let best = Infinity,
      end = 0;
    for (const word of words) {
      const i = word.index + word[0].length;
      if (i > max) break;
      if (i < minimum) continue;
      if (/[.?!。？！]$/.test(word[0]) && (first || sentences <= left)) {
        end = i;
        break;
      }
      const score =
        Math.abs(i - target) +
        (/[.?!。？！]$/.test(word[0]) || i === remaining.length
          ? 0
          : /[,;:]$/.test(word[0])
            ? 18
            : 40);
      if (score < best) {
        best = score;
        end = i;
      }
    }
    if (!end) return null;
    slides.push(remaining.slice(0, end));
    remaining = remaining.slice(end).trimStart();
  }
  return remaining ? null : slides;
}
