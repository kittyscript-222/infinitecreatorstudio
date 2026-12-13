// Pace follows the words in each cue. Keep a deliberate newline as a break
// and split long runs so the next line is visible during rehearsal.
export function prepareScript(text: string, pace: number) {
  if (!Number.isInteger(pace) || pace < 60 || pace > 240 || text.length > 12000)
    throw Error("Script or reading pace out of range");
  let count = 0;
  const segments = [];
  for (const line of text.split(/\r\n?|\n/)) {
    const words = line.match(/\S+/gu) ?? [];
    for (let i = 0; i < words.length;) {
      const start = (count * 60) / pace;
      const chunk: string[] = [];
      do {
        const next = words[i++];
        chunk.push(next);
        count++;
        if (/[.!?。！？]["'”’)]?$/u.test(next)) break;
      } while (
        i < words.length &&
        chunk.length < 10 &&
        chunk.join(" ").length < 64
      );
      segments.push({
        name: "Cue",
        text: chunk.join(" "),
        start,
        end: (count * 60) / pace,
      });
    }
  }
  return { segments, count, duration: (count * 60) / pace };
}
