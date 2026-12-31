import { formats, type Job, type Word } from "./edit";
import { palettes, type Pen } from "./reel-art";
import { beatRole, canvasTypeface } from "./typefaces";
import { readableInk } from "./cut-check";
import { highlightGroups, phraseCues } from "./reel-finish";

export type CaptionTrack = Pick<
  Job,
  "art" | "words" | "draft" | "settings" | "scriptless" | "cues"
>;

export function previewCaptions(c: Pen, track: CaptionTrack) {
  const job = {
    ...track,
    settings: { ...track.settings, format: "portrait" as const },
  };
  const groups = highlightGroups(job.words);
  const clean =
    job.settings.editorial && !job.settings.highlight
      ? naturalCaptions(c, job, job.words)
      : undefined;
  return (time: number) => {
    c.save();
    c.scale(c.canvas.width / 1080, c.canvas.height / 1920);
    if (clean) clean(time);
    else captions(groups, c, job, job.words, time, 0, 0);
    c.restore();
  };
}
export function naturalCaptions(c: Pen, job: CaptionTrack, words: Word[]) {
  const { width, height } = formats[job.settings.format ?? "portrait"];
  const { fonts, size, alignment } = job.draft.style;
  const family =
    fonts === "Sans" ? "sans-serif" : fonts === "Mono" ? "monospace" : "serif";
  const fontSize = Math.round(Math.min(width * 0.066, size * 0.86));
  const left = width * 0.09,
    maxWidth = width * 0.77;
  const font = canvasTypeface(
    fonts,
    fontSize,
    "600 " + fontSize + "px " + family,
    1,
  );
  c.font = font;
  const cues = phraseCues(words, (text) => c.measureText(text).width, maxWidth);
  let index = 0;
  return (time: number) => {
    if (index && time < cues[index - 1].end) index = 0;
    while (index < cues.length && cues[index].end <= time) index++;
    const cue = cues[index];
    if (!cue || time < cue.start) return;
    c.save();
    const turn =
      job.art?.automatic &&
      !job.art.sections.length &&
      cue.start > 3 &&
      (cue.lines.some((line) =>
        line.split(/\s+/).some((w) => job.cues?.accents.includes(w)),
      ) ||
        /^(?:first|finally|instead|remember|step|before|after|why|imagine|[0-9])/i.test(
          cue.lines[0],
        ));
    c.font = turn
      ? canvasTypeface(
          fonts === "Barlow 700" ? "Fraunces 500 italic" : fonts,
          fontSize,
          font,
          2,
        )
      : font;
    c.lineJoin = "round";
    c.textAlign = alignment === "left" ? "left" : "center";
    c.textBaseline = "alphabetic";
    const x = alignment === "left" ? left : left + maxWidth / 2;
    const baseline =
      job.settings.captionZone === "upper"
        ? height * 0.15 + fontSize * (1 + (cue.lines.length - 1) * 1.14)
        : job.settings.captionZone === "middle"
          ? height * 0.5 + fontSize * cue.lines.length * 0.57
          : height * (height > width ? 0.755 : 0.83);
    c.lineWidth = fontSize * 0.083;
    c.strokeStyle = "rgba(0,0,0,.68)";
    c.fillStyle = job.art ? palettes[job.art.color][0] : "#fff";
    for (const [i, text] of cue.lines.entries()) {
      const y = baseline - (cue.lines.length - 1 - i) * fontSize * 1.14;
      c.shadowColor = "rgba(0,0,0,.8)";
      c.shadowBlur = fontSize * 0.14 * c.getTransform().a;
      c.shadowOffsetY = fontSize * 0.045 * c.getTransform().a;
      c.strokeText(text, x, y, maxWidth);
      c.shadowColor = "transparent";
      c.fillText(text, x, y, maxWidth);
    }
    c.restore();
  };
}

export function captions(
  groups: ReturnType<typeof highlightGroups>,
  c: Pen,
  job: CaptionTrack,
  words: Word[],
  t: number,
  beat: number,
  portion: number,
) {
  if (job.scriptless && !job.words.length) return;
  const { alignment, fonts, size, palette } = job.draft.style;
  const active = words.findIndex((w, i) => w.start <= t && groups[i].until > t);
  if (job.words.length && active < 0) return;
  const group = groups[active]?.first ?? 0;
  const line = job.words.length
    ? words.slice(group, groups[active]?.end).map((w) => w.word)
    : job.draft.lines[beat].trim().split(/\s+/);
  const current = job.words.length
    ? active - group
    : Math.min(line.length - 1, Math.floor(portion * line.length));
  const family =
    fonts === "Sans" ? "sans-serif" : fonts === "Mono" ? "monospace" : "serif";
  const { width: frameWidth, height: frameHeight } =
    formats[job.settings.format ?? "portrait"];
  const boxWidth = Math.round(frameWidth * 0.84);
  const padding = 32;
  const maxText = boxWidth - 2 * padding;
  let n = size;
  const rows: { i: number; w: number }[][] = [];
  function layout() {
    c.font = canvasTypeface(
      fonts,
      n,
      "bold " + n + "px " + family,
      beatRole(beat, job.draft.lines.length),
    );
    rows.length = 0;
    let width = 0;
    for (const [i, text] of line.entries()) {
      const w = Math.min(maxText, c.measureText(text).width + n * 0.28);
      if (!rows.length || width + w > maxText) {
        rows.push([]);
        width = 0;
      }
      rows[rows.length - 1].push({ i, w });
      width += w;
    }
  }
  layout();
  while (rows.length * n * 1.28 > frameHeight * 0.57 && n > 18) {
    n -= 4;
    layout();
  }
  const block = 60 + rows.length * n * 1.28;
  const limit = frameHeight * (frameHeight > frameWidth ? 0.84 : 0.91);
  const bottom = Math.round(
    Math.min(
      limit,
      job.settings.captionZone === "upper"
        ? frameHeight * 0.14 + block
        : job.settings.captionZone === "middle"
          ? (frameHeight + block) / 2
          : limit,
    ),
  );
  const top = bottom - 36 - rows.length * n * 1.28;
  c.fillStyle = palette[1];
  c.beginPath();
  c.roundRect(
    (frameWidth - boxWidth) / 2,
    top - 24,
    boxWidth,
    bottom - top + 24,
    26,
  );
  c.fill();
  for (const [j, row] of rows.entries()) {
    let x =
      alignment === "left"
        ? (frameWidth - boxWidth) / 2 + padding
        : frameWidth / 2 - row.reduce((sum, p) => sum + p.w, 0) / 2;
    const y = top + n * (1 + j * 1.28);
    for (const { i, w } of row) {
      const lit = job.settings.highlight && i === current;
      if (lit) {
        c.fillStyle = job.art ? palettes[job.art.color][2] : "#fded75";
        c.beginPath();
        c.roundRect(x - 3, y - n * 0.94, w, n * 1.17, 10);
        c.fill();
      }
      c.fillStyle = lit
        ? job.art
          ? palettes[job.art.color][1]
          : "#161925"
        : readableInk(palette[1], palette[0]);
      c.fillText(line[i], x + n * 0.08, y, w - n * 0.16);
      x += w;
    }
  }
}
