import type { Settings } from "./edit";

const looks = [
  ["Clean editorial", "natural", 1, true, false],
  ["Podcast", "auto", 1, true, false],
  ["Cinema", "cinematic", 1, true, false],
  ["Tutorial", "bright", 1, false, true],
  ["High energy", "auto", 1.08, false, true],
  ["Luxury", "bright", 1, true, false],
  ["Storytelling", "cinematic", 1, false, true],
  ["Documentary", "natural", 1, true, true],
] as const;
export const finishes = looks.map(([name, grade, speed, quiet, highlight]) => ({
  name,
  settings: {
    grade,
    speed,
    highlight,
    editorial: quiet,
    preservePauses: quiet,
    silence: !quiet,
    transition: name === "Cinema" || name === "Luxury" ? "fade" : "cut",
    voiceBalance: true,
  } satisfies Partial<Settings>,
}));

// Luma and large frame changes are proxies for appearance, not source edit decisions.
export function reference(frames: Uint8Array[]) {
  const size = frames[0]?.length;
  if (!size || frames.length < 3 || frames.some((f) => f.length !== size))
    throw new Error("Incomplete sample");
  let changes = 0,
    total = 0;
  frames.forEach((f, i) => {
    let delta = 0;
    for (let j = 0; j < size; j++) {
      total += f[j];
      if (i) delta += Math.abs(f[j] - frames[i - 1][j]);
    }
    if (delta / size > 45) changes++;
  });
  const light = Math.round(total / (frames.length * size));
  const fraction = changes / (frames.length - 1);
  const fast = fraction >= 0.25;
  return {
    light,
    changes,
    intervals: frames.length - 1,
    settings: {
      grade: light < 85 ? "cinematic" : light > 160 ? "bright" : "natural",
      transition: fast ? "cut" : "auto",
      preservePauses: fraction < 0.12,
      speed: fast ? 1.05 : 1,
      silence: fraction >= 0.12,
    } satisfies Partial<Settings>,
  };
}

export type ReferenceSample = ReturnType<typeof reference> & {
  signature?: ReturnType<typeof shotSignature>;
  zone?: Settings["captionZone"];
  quiet?: number;
  opening: number;
  seconds: number;
};
// Discard silent soundtracks. Compare the quieter quarter-second windows
// with the track's normal level so recording gain has less influence.
export function quietShare(levels: Float32Array) {
  const values = Array.from(levels).filter((n) => Number.isFinite(n) && n >= 0);
  if (values.length < 8) return;
  const high = values.slice().sort((a, b) => a - b)[
    Math.floor(values.length * 0.9)
  ];
  if (high < 0.003) return;
  return Math.round(
    (100 * values.filter((n) => n < high * 0.09).length) / values.length,
  );
}
function middle(numbers: number[]) {
  const sorted = numbers.slice().sort((a, b) => a - b);
  return (
    (sorted[Math.floor(sorted.length / 2)] +
      sorted[Math.floor((sorted.length - 1) / 2)]) /
    2
  );
}
export function blendReferences(
  samples: ReferenceSample[],
  color = -1,
  pace = -1,
) {
  if (!samples.length) throw Error("No reference video");
  const visual = samples[color] ? [samples[color]] : samples;
  const timing = samples[pace] ? [samples[pace]] : samples;
  const light = middle(visual.map((r) => r.light));
  const rate = middle(timing.map((r) => r.changes / r.intervals));
  const audio = timing.flatMap((r) => (r.quiet === undefined ? [] : [r.quiet]));
  const quiet = audio.length ? middle(audio) : undefined;
  const fast = rate >= 0.25;
  const preservePauses =
    quiet === undefined ? rate < 0.12 : quiet >= 20 || (!fast && rate < 0.12);
  return {
    grade: light < 85 ? "cinematic" : light > 160 ? "bright" : "natural",
    speed: fast && !preservePauses ? 1.05 : 1,
    transition: fast ? "cut" : "auto",
    silence: !preservePauses,
    preservePauses,
  } satisfies Partial<Settings>;
}

// A text-like band has several closely spaced high-contrast vertical strokes
// over multiple rows. Suppress highly textured frames and inconsistent bands.
export function textBand(frame: Uint8Array, width: number) {
  const height = frame.length / width;
  if (width < 80 || height < 50 || !Number.isInteger(height)) return;
  const bands = [0, 0, 0];
  for (let y = Math.floor(0.09 * height); y < height * 0.87; y++) {
    let edges = 0,
      first = width,
      last = 0;
    for (let x = Math.ceil(width * 0.1); x < width * 0.9; x++) {
      const i = y * width + x;
      if (Math.abs(frame[i] - frame[i - 1]) > 85) {
        edges++;
        first = Math.min(x, first);
        last = x;
      }
    }
    if (edges >= 10 && last - first > width * 0.24 && edges < width * 0.47)
      bands[y / height < 0.375 ? 0 : y / height < 0.625 ? 1 : 2]++;
  }
  const best = Math.max(...bands);
  if (
    best < 3 ||
    best > height * 0.18 ||
    bands.reduce((s, v) => s + v, 0) > best * 1.5
  )
    return;
  return (["upper", "middle", "lower"] as const)[bands.indexOf(best)];
}
export function consistentBand(bands: ReturnType<typeof textBand>[]) {
  return (["upper", "middle", "lower"] as const).find(
    (z) =>
      bands.filter((b) => b === z).length >= Math.max(3, bands.length * 0.6),
  );
}

// Sampled at 2 Hz. Report evidence of center scaling and text changes only
// where adjacent frames match. A hard cut should never vote for both.
export function shotSignature(
  frames: Uint8Array[],
  width: number,
  seconds: number,
  zone?: Settings["captionZone"],
) {
  const h = frames[0].length / width;
  const band = zone === "upper" ? 0.23 : zone === "middle" ? 0.5 : 0.73;
  let cuts = 0,
    zooms = 0,
    typeChanges = 0,
    ramps = 0,
    prior = 0;
  const tones: number[] = [];
  for (const [i, f] of frames.entries()) {
    const a = frames[i - 1];
    let tone = 0,
      delta = 0,
      text = 0,
      n = 0;
    const resampled = [0, 0, 0, 0],
      scales = [0.88, 0.94, 1.06, 1.12];
    let points = 0;
    for (let y = 0; y < h; y += 3)
      for (let x = 0; x < width; x += 3) {
        const k = y * width + x;
        tone += f[k];
        points++;
        if (!a) continue;
        const d = Math.abs(a[k] - f[k]);
        if (zone && Math.abs(y / h - band) < 0.11) {
          text += d;
          n++;
          continue;
        }
        delta += d;
        for (let j = 0; j < 4; j++) {
          const px = Math.round((x - width / 2) * scales[j] + width / 2),
            py = Math.round((y - h / 2) * scales[j] + h / 2);
          resampled[j] +=
            px >= 0 && py >= 0 && px < width && py < h
              ? Math.abs(a[py * width + px] - f[k])
              : d;
        }
      }
    tones.push(tone / points);
    const change = delta / (points - n);
    if (change > 45) cuts++;
    else {
      if (change > 8 && Math.min(...resampled) < delta * 0.68) zooms++;
      if (n && text / n > Math.max(12, change * 2)) typeChanges++;
      if (
        i > 1 &&
        change >= 17 &&
        prior >= 17 &&
        prior <= 45 &&
        Math.abs(tones[i] - tones[i - 2]) > 32
      )
        ramps++;
    }
    prior = change;
  }
  return { secondsPerShot: seconds / (cuts + 1), zooms, typeChanges, ramps };
}

// Require a two-thirds consensus across usable references. Each caption
// position already requires consistent evidence across frames in its own clip.
export function signatureSettings(
  samples: ReferenceSample[],
): Partial<Settings> {
  const valid = samples.filter((s) => s.signature && s.seconds >= 4);
  if (!valid.length) return {};
  const agrees = (predicate: (s: ReferenceSample) => boolean) =>
    valid.filter(predicate).length >= Math.ceil((valid.length * 2) / 3);
  const captionZone = (["upper", "middle", "lower"] as const).find((zone) =>
    agrees((s) => s.zone === zone),
  );
  const choices: Partial<Settings> = {};
  if (captionZone) {
    choices.captionZone = captionZone;
    if (agrees((s) => s.zone === captionZone && s.signature!.typeChanges >= 2))
      choices.highlight = true;
  }
  if (
    agrees((s) => s.signature!.ramps >= 2 && s.signature!.secondsPerShot >= 3)
  )
    choices.transition = "fade";
  if (
    agrees(
      (s) =>
        s.signature!.secondsPerShot >= 4 &&
        s.signature!.zooms === 0 &&
        (s.quiet ?? 0) >= 15,
    )
  )
    choices.editorial = true;
  return choices;
}
