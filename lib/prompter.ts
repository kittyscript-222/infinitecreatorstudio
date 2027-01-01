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

export function applyTiming(
  script: ReturnType<typeof prepareScript>,
  ends: number[],
) {
  if (!ends.length || ends.length !== script.segments.length)
    throw Error("Time every cue before applying your reading.");
  const segments = script.segments.map((cue, i) => {
    const start = ends[i - 1] ?? 0;
    const end = ends[i];
    if (
      !Number.isFinite(end) ||
      end >= 86400 ||
      Math.round(end * 1000) <= Math.round(start * 1000)
    )
      throw Error("Each cue needs a later end time.");
    return { ...cue, start, end };
  });
  return { ...script, segments, duration: ends[ends.length - 1] };
}

export async function openScript(file: Blob) {
  if (file.size > 48003) throw Error("Script too large");
  const text = new TextDecoder("utf-8", { fatal: true })
    .decode(await file.arrayBuffer())
    .replace(/\r\n?/g, "\n");
  if (!text.trim() || text.length > 12000 || text.includes("\0"))
    throw Error("Invalid script");
  return text;
}

export function readRehearsal(raw: string) {
  if (raw.length > 160000) throw Error("Invalid recovery size");
  const { text, pace, ends } = JSON.parse(raw);
  if (typeof text !== "string" || text.includes("\0"))
    throw Error("Invalid script");
  const script = prepareScript(text, pace);
  if (ends !== undefined) {
    if (!Array.isArray(ends)) throw Error("Invalid cue list");
    applyTiming(script, ends);
  }
  return {
    text: text as string,
    pace: pace as number,
    ends: ends as number[] | undefined,
  };
}
