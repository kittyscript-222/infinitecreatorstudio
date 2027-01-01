import type { Effect } from "./reel-effects";
import { stretch } from "./reel-audio";
import type { Shot } from "./rough-cut";
import type { Draft } from "./ai/model";

export type Range = { start: number; end: number };
export type Word = Range & { word: string; decision?: "keep" | "cut" };
export const formats = {
  portrait: { width: 1080, height: 1920, label: "Vertical · 9:16" },
  feed: { width: 1080, height: 1350, label: "Feed · 4:5" },
  square: { width: 1080, height: 1080, label: "Square · 1:1" },
  landscape: { width: 1920, height: 1080, label: "Widescreen · 16:9" },
};
export type Format = keyof typeof formats;
export function renderSize(
  format: Format | undefined,
  action: "hd" | "4k" | "preview",
) {
  const { width, height } = formats[format ?? "portrait"];
  const scale = action === "preview" ? 1 / 3 : action === "4k" ? 2 : 1;
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    scale,
  };
}

export function framing(
  frame: { width: number; height: number },
  image: { width: number; height: number },
  fit: boolean,
  zoom: number,
) {
  const x = frame.width / image.width,
    y = frame.height / image.height;
  const scale = fit ? Math.min(x, y) : Math.max(x, y) * zoom;
  return { w: image.width * scale, h: image.height * scale };
}
export type Settings = {
  captionZone?: "upper" | "middle" | "lower";
  editorial?: boolean;
  roomReduction?: boolean;
  accents?: boolean;
  effect?: Effect;
  effectVolume?: number;
  voiceBalance?: boolean;
  preservePauses?: boolean;
  format?: Format;
  fit?: boolean;
  silence: boolean;
  fillers: boolean;
  highlight: boolean;
  track: boolean;
  faces?: boolean;
  grade: "natural" | "auto" | "cinematic" | "bright";
  transition: "cut" | "fade" | "auto";
  broll: boolean;
  musicSync: boolean;
  volume: number;
  speed: number;
  limit: number;
};
export const defaults: Settings = {
  format: "portrait",
  fit: false,
  silence: false,
  fillers: false,
  highlight: true,
  track: true,
  grade: "auto",
  transition: "auto",
  broll: false,
  musicSync: true,
  volume: 18,
  speed: 1,
  limit: 60,
};
export type Job = {
  cues?: import("./auto-cues").Cues;
  art?: import("./reel-art").Art;
  cover?: boolean;
  scriptless?: boolean;
  files: File[];
  shots: Shot[];
  draft: Draft;
  settings: Settings;
  music?: File;
  words: Word[];
  focus: number;
  punch: boolean;
  action: "speech" | "srt" | "vtt" | "preview" | "hd" | "4k";
  mp4: boolean;
};
export const rate = 48000;

export function instructions(text: string): Partial<Settings> {
  const s = text.toLowerCase();
  const changes: Partial<Settings> = {};
  if (/\b(widescreen|landscape|16:9)\b/.test(s)) changes.format = "landscape";
  else if (/\b(square|1:1)\b/.test(s)) changes.format = "square";
  else if (/\b4:5\b/.test(s)) changes.format = "feed";
  else if (/\b(vertical|portrait|9:16)\b/.test(s)) changes.format = "portrait";
  if (/fit (the )?(whole |entire )?(image|frame|video)|no crop/.test(s))
    changes.fit = true;
  else if (/fill (the )?frame/.test(s)) changes.fit = false;
  if (/documentary|slower|more intimate|gentler pace/.test(s)) {
    Object.assign(changes, {
      editorial: true,
      highlight: false,
      voiceBalance: true,
      speed: /slower|more intimate/.test(s) ? 0.95 : 1,
      transition: "cut",
      silence: false,
    });
    if (s.includes("documentary")) changes.grade = "cinematic";
  }
  if (
    /reduce (?:the )?(?:room|background) noise|noise reduction|denoise/.test(s)
  )
    changes.roomReduction = true;
  if (
    /keep (?:the )?room tone|no noise reduction|without noise reduction/.test(s)
  )
    changes.roomReduction = false;
  const fx = /soft mix|pops?.*clicks?|clicks?.*pops?/.test(s)
    ? "Soft mix"
    : /\bwhoosh(es)?\b/.test(s)
      ? "Airy whoosh"
      : /\bsoft pops?\b/.test(s)
        ? "Soft pop"
        : /\bclick (sounds?|effects?)\b/.test(s)
          ? "Click"
          : undefined;
  if (
    /\b(no|mute|remove|disable) (the )?(sound effects|sfx|whooshes|pops|clicks)\b/.test(
      s,
    )
  )
    changes.accents = false;
  else if (fx) {
    changes.accents = true;
    changes.effect = fx;
  }
  if (/quieter music|lower (?:the )?music/.test(s)) changes.volume = 10;
  if (/mute (?:the )?music/.test(s)) changes.volume = 0;
  if (/cinematic|film look/.test(s)) {
    changes.grade = "cinematic";
    changes.transition = "fade";
  }
  if (/bright/.test(s)) changes.grade = "bright";
  if (/natural(?!\s+(?:pauses?|pacing|voice|speech))|no filter/.test(s))
    changes.grade = "natural";
  if (
    /(?:clean|balance|level|enhance|polish)(?: up)? (?:my |the )?(?:audio|voice|speech|dialogue)/.test(
      s,
    )
  )
    changes.voiceBalance = true;
  if (/(?:original|untouched|raw) (?:audio|voice|sound)/.test(s))
    changes.voiceBalance = false;
  if (/minimalist|editorial captions|subtle captions/.test(s)) {
    changes.editorial = true;
    changes.highlight = false;
  }
  if (/hard cuts?|no transitions?/.test(s)) changes.transition = "cut";
  if (/faster|snappier|speed up/.test(s)) changes.speed = 1.2;
  if (/normal speed/.test(s)) changes.speed = 1;
  if (/silence|pauses|dead air/.test(s))
    changes.silence =
      !/(?:keep|preserve|leave|do not (?:cut|trim|remove)|don[’']t (?:cut|trim|remove)) (?:(?:the|my|natural|intentional|all) )*(silence|pauses|dead air)/.test(
        s,
      );
  if (/filler|ums? and uhs?/.test(s))
    changes.fillers = !/keep (the )?filler/.test(s);
  if (/b[- ]?roll|cutaways/.test(s))
    changes.broll = !/no (b[- ]?roll|cutaways)/.test(s);
  if (/follow|track|reframe/.test(s)) changes.track = !/no tracking/.test(s);
  if (
    /face tracking|(?:follow|track|frame) (?:my |the )?(?:face|speaker|presenter)/.test(
      s,
    )
  ) {
    changes.faces =
      !/(?:no|disable|without|stop) face tracking|do not (?:follow|track|frame)/.test(
        s,
      );
    if (changes.faces) changes.track = true;
  }
  if (/highlight|karaoke/.test(s))
    changes.highlight = !/no (?:word )?(?:highlight|karaoke)/.test(s);
  if (/beat|sync/.test(s)) changes.musicSync = true;
  const length = s.match(
    /\b(under|shorter than|at most|to|limit to)?\s*(\d{1,2})\s*s(ec(ond)?s?)?\b/,
  );
  if (length && +length[2] >= 2 && +length[2] <= 60)
    changes.limit =
      +length[2] - (["under", "shorter than"].includes(length[1]) ? 1 : 0);
  return changes;
}

// Only remove sustained quiet, leaving a margin on each side of speech.
export function silenceRanges(
  pcm: Float32Array,
  editorial = false,
  speech: Word[] = [],
) {
  const out: Range[] = [];
  let from = 0,
    active = false;
  const block = rate / 50;
  // With no reliable transcript, protect soft speech as well as normal speech.
  const quietPower = editorial ? 0.002 ** 2 : 0.01 ** 2;
  function endGap(i: number) {
    const internal = from > 0 && i < pcm.length;
    const hold = editorial && internal;
    const previous = speech[wordIndex - 1];
    const reflective =
      hold &&
      previous &&
      Math.abs(previous.end - from / rate) < 0.12 &&
      /[?！!？…]$/.test(previous.word);
    if (i - from >= rate * (reflective ? 1.3 : hold ? 0.82 : 0.45))
      out.push({
        start: from / rate + (reflective ? 0.55 : hold ? 0.22 : 0.09),
        end: i / rate - (hold ? 0.16 : 0.09),
      });
    from = i + block;
  }
  let wordIndex = 0;
  for (let i = 0; i < pcm.length; i += block) {
    while (wordIndex < speech.length && speech[wordIndex].end * rate <= i)
      wordIndex++;
    const word = speech[wordIndex];
    const spoken = word && word.start * rate < i + block;
    let energy = 0;
    for (let j = i; j < Math.min(i + block, pcm.length); j++)
      energy += pcm[j] ** 2;
    if (spoken || energy / Math.min(block, pcm.length - i) > quietPower) {
      endGap(i);
      active = true;
    }
  }
  endGap(pcm.length);
  return active ? out : [];
}
export const filler = (s: string) => /^(um+|uh+)[.,!?…]*$/i.test(s.trim());
export function omitWord(w: Word, auto: boolean) {
  return (
    w.decision === "cut" || (w.decision !== "keep" && auto && filler(w.word))
  );
}
export function keepRanges(duration: number, remove: Range[]) {
  const keep: Range[] = [];
  let start = 0;
  for (const r of [...remove].sort((a, b) => a.start - b.start)) {
    if (r.end <= start || r.start >= duration || r.end <= r.start) continue;
    if (r.start - start > 0.04) keep.push({ start, end: r.start });
    start = Math.max(start, r.end);
  }
  if (duration - start > 0.04) keep.push({ start, end: duration });
  return keep;
}
export function timeline(job: Job, pcm: Float32Array) {
  const { settings: s, words } = job;
  const remove = s.silence
    ? silenceRanges(
        pcm,
        s.editorial,
        words.filter(
          (w) =>
            w.decision === "keep" || (s.editorial && !omitWord(w, s.fillers)),
        ),
      )
    : [];
  remove.push(...words.filter((w) => omitWord(w, s.fillers)));
  const ranges = keepRanges(pcm.length / rate, remove);
  const clips: (Shot & { at: number; until: number; originalStart: number })[] =
    [];
  const captions: Word[] = [];
  let lastCaption: Word | undefined;
  let duration = 0;
  const sound = new Float32Array(
    Math.ceil(Math.min(s.limit * rate, pcm.length / s.speed)),
  );
  for (const r of ranges) {
    const length = Math.min((r.end - r.start) / s.speed, s.limit - duration);
    if (length <= 0) break;
    const end = r.start + length * s.speed;
    let position = 0;
    for (const shot of job.shots) {
      const a = Math.max(position, r.start),
        b = Math.min(position + shot.length, end);
      if (b > a + 0.00001)
        clips.push({
          ...shot,
          originalStart: a,
          start: shot.start + a - position,
          length: b - a,
          at: duration + (a - r.start) / s.speed,
          until: duration + (b - r.start) / s.speed,
        });
      position += shot.length;
    }
    for (const w of words) {
      if (w.end <= r.start || w.start >= end || omitWord(w, s.fillers))
        continue;
      const endTime = duration + (Math.min(end, w.end) - r.start) / s.speed;
      // A removed pause can split one caption across two retained ranges.
      if (lastCaption === w) captions[captions.length - 1].end = endTime;
      else
        captions.push({
          word: w.word,
          start: duration + (Math.max(r.start, w.start) - r.start) / s.speed,
          end: endTime,
        });
      lastCaption = w;
    }
    const first = Math.round(duration * rate),
      last = Math.round((duration + length) * rate);
    const samples = sound.subarray(first, last);
    const begin = Math.round(r.start * rate);
    if (s.speed === 1) samples.set(pcm.subarray(begin, begin + samples.length));
    else stretch(pcm.subarray(begin, Math.round(end * rate)), samples);
    for (let j = 0; j < Math.min(192, samples.length); j++) {
      samples[j] *= j / 192;
      samples[samples.length - 1 - j] *= j / 192;
    }
    duration += length;
  }
  if (duration < 0.25 || !clips.length)
    throw Error("No usable audio remains. Turn off cleanup.");
  return {
    clips,
    captions,
    duration,
    sound: sound.subarray(0, Math.round(duration * rate)),
  };
}

// Detect attacks using short-time energy against a rolling baseline.
export function attacks(samples: Float32Array) {
  const peaks: number[] = [];
  let avg = 0;
  for (let i = 0; i < samples.length; i += 480) {
    let e = 0;
    for (let j = i; j < Math.min(i + 480, samples.length); j++)
      e += samples[j] ** 2;
    if (e > Math.max(0.12, avg * 2.4) && i / rate - (peaks.at(-1) ?? -1) > 0.22)
      peaks.push(i / rate);
    avg = 0.87 * avg + 0.13 * e;
  }
  return peaks;
}
export function syncCuts(
  clips: ReturnType<typeof timeline>["clips"],
  peaks: number[],
  speech: Word[] = [],
  broll = false,
) {
  for (let i = 1; i < clips.length; i++) {
    const prev = clips[i - 1],
      next = clips[i];
    // A timing change stretches both pictures but leaves the dialogue
    // track untouched. Keep speaking shots and the narration take locked.
    if (
      (broll &&
        Math.abs(prev.originalStart + prev.length - next.originalStart) >
          0.001) ||
      (!broll && speech.some((w) => w.start < next.until && w.end > prev.at)) ||
      (prev.source === next.source &&
        Math.abs(prev.start + prev.length - next.start) < 0.001)
    )
      continue;
    const nearest = peaks
      .filter((t) => t > prev.at + 0.2 && t < next.until - 0.2)
      .sort((a, b) => Math.abs(a - next.at) - Math.abs(b - next.at))[0];
    if (nearest !== undefined && Math.abs(next.at - nearest) < 0.15) {
      // In B-roll mode the first source runs continuously under inserts.
      // Slip its in/out point with the cut, keeping its playback speed.
      if (broll && prev.source === 0)
        prev.length *= (nearest - prev.at) / (prev.until - prev.at);
      if (broll && next.source === 0) {
        const slip =
          ((nearest - next.at) * next.length) / (next.until - next.at);
        next.start += slip;
        next.originalStart += slip;
        next.length -= slip;
      }
      prev.until = next.at = nearest;
    }
  }
}
export function srt(words: Word[]) {
  if (!words.length) return "";
  const stamp = (t: number) =>
    new Date(Math.round(t * 1000))
      .toISOString()
      .slice(11, 23)
      .replace(".", ",");
  return (
    words
      .map((w, i) =>
        [
          i + 1,
          stamp(w.start) + " --> " + stamp(w.end),
          w.word.replace(/\s+/g, " "),
        ].join("\n"),
      )
      .join("\n\n") + "\n"
  );
}

export function scriptCues(
  clips: ReturnType<typeof timeline>["clips"],
  lines: string[],
) {
  const cues: Word[] = [];
  let previous = -1;
  for (const clip of clips) {
    if (previous === clip.beat) cues[cues.length - 1].end = clip.until;
    else cues.push({ word: lines[clip.beat], start: clip.at, end: clip.until });
    previous = clip.beat;
  }
  return cues;
}
