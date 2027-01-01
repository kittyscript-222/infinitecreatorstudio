import { movements, motifs, type Section } from "./reel-art";

type Beat = Pick<Section, "duration" | "motion" | "graphic" | "position">;
const width = 54,
  height = 96;
type Frame = {
  at: number;
  gray: Uint8Array;
  warmth: number;
  detail: number[];
  contrast: number[];
  change: number;
  motion: Section["motion"];
};

export function sampleFrame(
  at: number,
  pixels: Uint8ClampedArray,
  prev?: Frame,
): Frame {
  const gray = new Uint8Array(width * height),
    detail = [0, 0, 0],
    contrast = [0, 0, 0];
  let change = 0,
    warmth = 0;
  for (let i = 0; i < gray.length; i++) {
    const j = i * 4;
    warmth += pixels[j] - pixels[j + 2];
    gray[i] = (pixels[j] * 3 + pixels[j + 1] * 6 + pixels[j + 2]) / 10;
    if (prev) change += Math.abs(prev.gray[i] - gray[i]);
  }
  // Count short, high-contrast strokes separately from broad image edges.
  for (let y = 4; y < height - 6; y++) {
    const band = Math.floor(y / 32);
    for (let x = 3; x < width - 3; x++) {
      const i = y * width + x;
      const l = gray[i] - gray[i - 2],
        r = gray[i] - gray[i + 2];
      if (l * r > 0 && Math.min(Math.abs(l), Math.abs(r)) > 55) detail[band]++;
      contrast[band] += Math.abs(l) + Math.abs(gray[i] - gray[i - width]);
    }
  }
  let motion: Section["motion"] = "Still";
  change /= gray.length;
  if (prev && change > 1 && change < 48) {
    // Compare the same crop under small global translations and scale changes.
    let best = Infinity;
    for (const [name, dx, k] of [
      ["Still", 0, 1],
      ["Pan left", 1, 1],
      ["Pan right", -1, 1],
      ["Zoom in", 0, 0.956],
      ["Pull back", 0, 1.044],
    ] as const) {
      let cost = 0;
      for (let y = 5; y < 91; y += 2)
        for (let x = 4; x < 50; x += 2) {
          const j =
            Math.round(48 + (y - 48) * k) * width +
            Math.round(27 + (x - 27) * k) +
            dx;
          cost += Math.min(65, Math.abs(gray[y * width + x] - prev.gray[j]));
        }
      if (cost < best * 0.87) {
        motion = name;
        best = cost;
      }
    }
  }
  return {
    at,
    warmth: warmth / gray.length,
    gray,
    change,
    detail,
    contrast,
    motion,
  };
}

export function suggest(frames: Frame[], duration: number): Beat[] {
  if (!frames.length || !Number.isFinite(duration) || duration <= 0)
    throw Error("No readable frames in this video.");
  const sorted = frames.map((f) => f.change).sort((a, b) => a - b);
  const baseline = sorted[Math.floor(sorted.length / 2)];
  const breaks = [0, duration];
  const candidates = frames
    .filter(
      (f, i) =>
        i &&
        f.change > Math.max(12, baseline * 1.9) &&
        f.change >= frames[i - 1].change &&
        f.change > (frames[i + 1]?.change ?? 0),
    )
    .sort((a, b) => b.change - a.change);
  for (const f of candidates) {
    if (breaks.length >= 21) break;
    if (breaks.every((t) => Math.abs(t - f.at) >= 0.55)) breaks.push(f.at);
  }
  // Give long, continuous takes editable beats even when no hard cuts are visible.
  while (breaks.length < 21) {
    breaks.sort((a, b) => a - b);
    let i = 1;
    for (let j = 2; j < breaks.length; j++)
      if (breaks[j] - breaks[j - 1] > breaks[i] - breaks[i - 1]) i = j;
    const length = breaks[i] - breaks[i - 1];
    if (length <= Math.max(5, duration / 10)) break;
    breaks.push(breaks[i] - length / 2);
  }
  breaks.sort((a, b) => a - b);
  return breaks.slice(1).map((end, i) => {
    const start = breaks[i],
      samples = frames.filter((f) => f.at >= start && f.at < end);
    const group = samples.length
      ? samples
      : [frames.find((f) => f.at >= start) ?? frames[frames.length - 1]];
    const avg = (fn: (f: Frame) => number) =>
      group.reduce((sum, f) => sum + fn(f), 0) / group.length;
    const strokes = [0, 1, 2].map((j) => avg((f) => f.detail[j]));
    const texture = [0, 1, 2].map((j) => avg((f) => f.contrast[j]));
    const strongest = Math.max(...strokes);
    const band =
      strongest > 24
        ? strokes.indexOf(strongest)
        : texture.indexOf(Math.min(...texture));
    const position = (["Top", "Center", "Bottom"] as const)[band];
    const votes = movements.map(
      (m) => group.slice(1).filter((f) => f.motion === m).length,
    );
    const motion = movements[votes.indexOf(Math.max(...votes))];
    let graphic: Section["graphic"] = "None";
    if (strongest > 52 && band === 0) graphic = "Magazine cover";
    else if (strongest > 25 && band !== 2) graphic = "Underline";
    else if (group.length > 2 && avg((f) => f.change) > 24 && end - start < 2)
      graphic = "Frame";
    else if (end - start > 5) graphic = "Progress";
    return {
      duration: Math.max(
        0.5,
        Math.min(60, Math.round((end - start) * 100) / 100),
      ),
      motion,
      position,
      graphic,
    };
  });
}

export function formatPrompt(beats: Beat[]) {
  return beats
    .map(
      (b) =>
        b.duration +
        "s · " +
        b.position +
        " text · " +
        b.motion +
        " · " +
        b.graphic,
    )
    .join("\n");
}
export function parsePrompt(prompt: string): Beat[] {
  const lines = prompt
    .trim()
    .split(/\n/)
    .filter((v) => v.trim());
  if (!lines.length || lines.length > 20)
    throw Error("Use one to 20 lines in the reference prompt.");
  return lines.map((line, i) => {
    const parts = line.split(/[·|]/).map((v) => v.trim().toLowerCase());
    const duration = Number(parts[0].replace(/s$/, ""));
    const position = (["Top", "Center", "Bottom"] as const).find(
      (x) => x.toLowerCase() === parts[1]?.replace(/ text$/, ""),
    );
    const motion = movements.find((x) => x.toLowerCase() === parts[2]);
    const graphic = motifs.find((x) => x.toLowerCase() === parts[3]);
    if (
      parts.length !== 4 ||
      !position ||
      !motion ||
      !graphic ||
      !(duration >= 0.5 && duration <= 60)
    )
      throw Error(
        "Check reference line " +
          (i + 1) +
          ". Use 0.5–60s · Top text · Zoom in · Underline, or choose another editor option.",
      );
    return { duration, position, motion, graphic };
  });
}

// Preserve authored lines and photo slots. Split the longest reference beat if
// necessary, retaining the relative pace of the others.
export function applyPrompt(prompt: string, base: Section[], minimum: number) {
  const plan = parsePrompt(prompt);
  while (plan.length < minimum) {
    const i = plan.reduce(
      (best, v, j) => (v.duration > plan[best].duration ? j : best),
      0,
    );
    const half = { ...plan[i], duration: Math.max(0.5, plan[i].duration / 2) };
    plan.splice(i, 1, half, { ...half });
  }
  return plan.map((beat, i): Section => ({
    ...(base[i] ?? { text: "", photos: [] }),
    ...beat,
    textOffset: undefined,
  }));
}

// Recommend existing presets from visual cues. This does not identify a font
// by name or infer a creator's settings from metadata.
export function recommend(frames: Frame[], beats: Beat[]) {
  const warmth = frames.reduce((sum, f) => sum + f.warmth, 0) / frames.length;
  const seconds = beats.reduce((sum, b) => sum + b.duration, 0) / beats.length;
  const opening = frames.filter((f) => f.at < Math.min(3, beats[0].duration));
  const headline =
    opening.some((f) => f.detail[0] > 52) ||
    beats[0].graphic === "Magazine cover";
  const rapid = seconds < 1.8;
  const motion = beats[0].motion;
  const palette =
    warmth > 28
      ? "Espresso"
      : warmth > 9
        ? "Champagne"
        : warmth < -9
          ? "Blue hour"
          : "Studio white";
  const font = headline
    ? "Trio 171 · Barlow Semi Condensed / Newsreader / IBM Plex Mono"
    : rapid
      ? "Trio 167 · Oswald / Spectral / Manrope"
      : seconds > 4
        ? "Trio 175 · Plus Jakarta Sans / Instrument Serif / Work Sans"
        : "Barlow 700";
  const animation = headline
    ? "Type lift"
    : rapid
      ? "Pop"
      : motion.startsWith("Pan")
        ? "Slide"
        : motion === "Zoom in"
          ? "Zoom"
          : seconds > 4
            ? "Fade"
            : "Rise";
  return { font, palette, animation, seconds, beats: beats.length } as const;
}
export type Recommendation = ReturnType<typeof recommend>;

// A reusable arrangement for talking-head edits. For the reviewed Reel,
// align to the observed inserts. For other imports use the same relative cues.
export function editorialPlan(prompt: string) {
  const beats = parsePrompt(prompt);
  const span = beats.reduce((n, b) => n + b.duration, 0);
  let at = 0;
  return formatPrompt(
    beats.map((b, i): Beat => {
      const start = at;
      at += b.duration;
      const contains = (t: number) =>
        start <= (span * t) / 46 && at > (span * t) / 46;
      const graphic = contains(4)
        ? "Twin reels"
        : contains(21)
          ? "Reel carousel"
          : contains(25)
            ? "Type echo"
            : "None";
      return {
        ...b,
        position: "Center",
        graphic,
        motion: graphic === "None" && i % 3 === 0 ? "Zoom in" : "Still",
      };
    }),
  );
}
export const editorialStyle = {
  font: "Trio 175 · Plus Jakarta Sans / Instrument Serif / Work Sans",
  palette: "Lemon light",
  animation: "Fade",
} as const;
export type ReferenceStyle =
  | Recommendation
  | (typeof editorialStyle & Pick<Recommendation, "beats" | "seconds">);

// Look for thin, bright lemon strokes over a darker field, avoiding large
// blocks of warm background. Sample more finely than the cut detector.
export function lemonStrokes(pixels: Uint8ClampedArray, w: number, h: number) {
  let count = 0;
  for (let y = Math.floor(h * 0.3); y < h * 0.73; y++)
    for (let x = 5; x < w - 5; x++) {
      const i = 4 * (y * w + x),
        r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2];
      if (
        r > 212 &&
        g > 201 &&
        Math.abs(r - g) < 36 &&
        g - b > 37 &&
        b > 75 &&
        g - pixels[i - 15] > 42 &&
        g - pixels[i + 17] > 42
      )
        count++;
    }
  return count >= 12 && count < w * h * 0.025;
}

export async function analyzeReel(
  file: File,
  signal: AbortSignal,
  progress: (value: number) => void,
  onStyle?: (value: Recommendation, lemon: boolean) => void,
) {
  const video = document.createElement("video"),
    canvas = document.createElement("canvas");
  canvas.width = width * 4;
  canvas.height = height * 4;
  let hits = 0;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw Error("Video analysis needs canvas support.");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const url = URL.createObjectURL(file);
  function wait(event: string, run: () => void) {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(fail, 15000);
      function finish() {
        clearTimeout(timer);
        video.removeEventListener(event, done);
        video.removeEventListener("error", fail);
        signal.removeEventListener("abort", fail);
      }
      function done() {
        finish();
        resolve();
      }
      function fail() {
        finish();
        reject(
          Error(
            "Couldn’t read this reference. Try a playable MP4 or WebM file.",
          ),
        );
      }
      if (signal.aborted) return fail();
      video.addEventListener(event, done);
      video.addEventListener("error", fail);
      signal.addEventListener("abort", fail);
      try {
        run();
      } catch {
        fail();
      }
    });
  }
  try {
    await wait("loadedmetadata", () => {
      video.src = url;
    });
    const length = video.duration;
    if (!Number.isFinite(length) || length <= 0 || !video.videoWidth)
      throw Error("Choose a video with a readable duration.");
    const count = Math.min(150, Math.max(1, Math.ceil(length * 5)));
    const frames: Frame[] = [];
    for (let i = 0; i < count; i++) {
      const at = (length * (i + 0.5)) / count;
      await wait("seeked", () => {
        video.currentTime = at;
      });
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      if (
        lemonStrokes(
          context.getImageData(0, 0, canvas.width, canvas.height).data,
          canvas.width,
          canvas.height,
        )
      )
        hits++;
      context.drawImage(video, 0, 0, width, height);
      frames.push(
        sampleFrame(
          at,
          context.getImageData(0, 0, width, height).data,
          frames.at(-1),
        ),
      );
      progress(Math.round((100 * (i + 1)) / count));
    }
    const beats = suggest(frames, length);
    onStyle?.(recommend(frames, beats), hits >= Math.max(3, count * 0.065));
    return formatPrompt(beats);
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
