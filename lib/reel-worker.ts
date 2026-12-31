import { isDepth, crownTracker } from "./depth-hooks";
import { hasPortraitLayout, decodePhotos, isPhotoStyle } from "./tiered-hooks";
import { starletFrame, type StarletFrame } from "./starlet";
import { prepareHook, usesPhoto } from "./hook-templates";
import { direction } from "./auto-direction";
import { palettes, title, locate, paintSection } from "./reel-art";
import { beatRole, canvasTypeface, prepareTypeface } from "./typefaces";
import { cutCheck, sceneReview, readableInk } from "./cut-check";
import { deliveryBeats, emphasisAt } from "./delivery";
import { faceMeter } from "./face-frame";
import { pan, cameraMoves, pushIn, filmGrade } from "./camera";
import {
  sceneAccents,
  quietRoom,
  balanceVoice,
  limitPeaks,
  softenJoin,
} from "./reel-audio";
import {
  highlightGroups,
  phraseCues,
  steadyPosition,
  mixUnderVoice,
} from "./reel-finish";
import { UserError } from "./user-error";
import { encodeToPort } from "./disk-render";
import { cutDuration } from "./reel-timeline";
import {
  ALL_FORMATS,
  Input,
  BlobSource,
  AudioSampleSink,
  AudioSampleSource,
  AudioSample,
  BufferTarget,
  StreamTarget,
  CanvasSink,
  CanvasSource,
  Output,
  Mp4OutputFormat,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
} from "mediabunny";
import {
  attacks,
  formats,
  framing,
  renderSize,
  rate,
  timeline,
  syncCuts,
  srt,
  type Job,
  type Word,
} from "./edit";
import { scriptCues } from "./edit";
import { beats } from "./ai/model";

function open(file: File) {
  return new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
}

async function audio(input: Input, start: number, length: number) {
  const track = await input.getPrimaryAudioTrack();
  const result = new Float32Array(Math.round(length * rate));
  if (!track) return result;
  const sink = new AudioSampleSink(track);
  for await (const sample of sink.samples(start, start + length)) {
    try {
      const data = new Float32Array(sample.numberOfFrames);
      const offset = Math.round((sample.timestamp - start) * rate);
      const last = Math.min(
        result.length,
        offset + Math.round(sample.duration * rate),
      );
      for (let channel = 0; channel < sample.numberOfChannels; channel++) {
        sample.copyTo(data, { planeIndex: channel, format: "f32-planar" });
        for (let i = Math.max(offset, 0); i < last; i++) {
          const pos = ((i - offset) * sample.sampleRate) / rate;
          const k = Math.floor(pos),
            a = data[k] || 0;
          result[i] +=
            (a + ((data[k + 1] ?? a) - a) * (pos - k)) /
            sample.numberOfChannels;
        }
      }
    } finally {
      sample.close();
    }
  }
  return result;
}
async function soundtrack(job: Job, inputs: Input[]) {
  const duration = cutDuration(job.shots);
  // In cutaway mode the first take supplies uninterrupted narration.
  if (job.settings.broll) return audio(inputs[0], 0, duration);
  const pcm = new Float32Array(Math.round(rate * duration));
  let offset = 0;
  for (const [i, shot] of job.shots.entries()) {
    const part = await audio(inputs[shot.source], shot.start, shot.length);
    const first = Math.round(offset * rate);
    pcm.set(part.subarray(0, pcm.length - first), first);
    const prior = job.shots[i - 1];
    if (
      prior &&
      (prior.source !== shot.source ||
        Math.abs(prior.start + prior.length - shot.start) > 1 / rate)
    )
      softenJoin(pcm, first);
    offset += shot.length;
  }
  return pcm;
}

function naturalCaptions(
  c: OffscreenCanvasRenderingContext2D,
  job: Job,
  words: Word[],
) {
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

function captions(
  groups: ReturnType<typeof highlightGroups>,
  c: OffscreenCanvasRenderingContext2D,
  job: Job,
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

// Follow moving detail with a damped crop, falling back to manual focus on flat scenes.
function analyzer() {
  const meter = new OffscreenCanvas(64, 36).getContext("2d", {
    willReadFrequently: true,
  })!;
  let prior: Uint8ClampedArray | undefined;
  return (image: CanvasImageSource) => {
    meter.drawImage(image, 0, 0, 64, 36);
    const data = meter.getImageData(0, 0, 64, 36).data;
    let total = 0,
      weighted = 0,
      vertical = 0,
      light = 0,
      texture = 0,
      movement = 0,
      neutral = 0,
      warmth = 0,
      highlights = 0;
    for (let i = 0; i < data.length; i += 4) {
      const x = (i / 4) % 64;
      const luma = (data[i] + data[i + 1] * 2 + data[i + 2]) / 4;
      // Only estimate color cast from a large sample of near-neutral midtones.
      if (
        luma > 65 &&
        luma < 205 &&
        Math.max(data[i], data[i + 1], data[i + 2]) -
          Math.min(data[i], data[i + 1], data[i + 2]) <
          24
      ) {
        neutral++;
        warmth += data[i] - data[i + 2];
      }
      light += luma;
      if (luma > 225) highlights++;
      if (x === 0) continue;
      const detail = Math.abs(data[i + 1] - data[i - 3]);
      const motion = prior ? Math.abs(data[i + 1] - prior[i + 1]) : 0;
      texture += detail;
      movement += motion;
      const weight = detail + motion * 3;
      total += weight;
      weighted += x * weight;
      vertical += (Math.floor(i / 256) + 0.5) * weight;
    }
    prior = data;
    return {
      y: total > 2500 ? vertical / total / 36 : null,
      x: total > 2500 ? weighted / total / 64 : null,
      cast:
        neutral >= 460 ? Math.max(-1, Math.min(1, warmth / neutral / 16)) : 0,
      exposure: light / 2304,
      detail: texture / 2304,
      motion: movement / 2304,
      brightness: Math.min(
        highlights > 230 ? 1.015 : highlights > 70 ? 1.08 : 1.3,
        Math.max(0.85, 130 / Math.max(1, light / 2304)),
      ),
    };
  };
}
async function render(job: Job, inputs: Input[], port?: MessagePort) {
  const pcm = await soundtrack(job, inputs);
  if (job.action === "speech") {
    const data = new Int16Array(Math.floor(pcm.length / 3));
    for (let i = 0; i < data.length; i++)
      data[i] = Math.round(
        Math.max(
          -1,
          Math.min(1, (pcm[3 * i] + pcm[3 * i + 1] + pcm[3 * i + 2]) / 3),
        ) * 32767,
      );
    if (!data.some((x) => Math.abs(x) > 100))
      throw new UserError("No audible speech track found.");
    postMessage({ pcm: data.buffer });
    return;
  }
  const { clips, sound, captions: words, duration } = timeline(job, pcm);
  const settings = job.settings;
  if (settings.roomReduction) quietRoom(sound, rate);
  const auto =
    job.art?.automatic && !job.art.sections.length
      ? direction(
          words,
          sound,
          rate,
          duration,
          clips.map((c) => c.at),
          job.cues,
        )
      : undefined;
  const emphases =
    settings.editorial && job.punch && !settings.fit
      ? (auto?.beats ?? deliveryBeats(words, sound, rate))
      : [];
  if (settings.voiceBalance) balanceVoice(sound);
  if (settings.accents) sceneAccents(sound, clips, words, rate);
  if (job.music) {
    const music = open(job.music);
    try {
      const bed = await audio(music, 0, duration);
      if (!bed.some((v) => Math.abs(v) > 0.001))
        throw new UserError("Music track is empty or unsupported.");
      if (settings.musicSync)
        syncCuts(clips, attacks(bed), words, settings.broll);
      if (settings.voiceBalance || (settings.editorial && words.length))
        mixUnderVoice(sound, bed, settings.volume / 100, rate);
      else
        for (let i = 0; i < sound.length; i++)
          sound[i] = Math.max(
            -1,
            Math.min(
              1,
              sound[i] +
                ((bed[i] * settings.volume) / 100) *
                  Math.min(1, ((sound.length - i) / rate) * 2),
            ),
          );
    } finally {
      music.dispose();
    }
  }
  if (settings.voiceBalance) limitPeaks(sound);
  const subtitles =
    job.scriptless && !job.words.length
      ? undefined
      : srt(job.words.length ? words : scriptCues(clips, job.draft.lines));
  if (job.action === "srt" || job.action === "vtt") {
    if (!subtitles)
      throw new UserError(
        "No captions remain after cleanup. Check your timing and trim settings.",
      );
    postMessage({ srt: subtitles, duration });
    return;
  }
  if (auto && job.draft.style.fonts === "Barlow 700" && words.length)
    await prepareTypeface("Fraunces 500 italic").catch(() => undefined);
  await Promise.all([
    prepareTypeface(job.draft.style.fonts),
    prepareHook(job.art?.animation ?? "Still"),
  ]).catch(() => {
    throw new UserError("Could not load the selected font. Please retry.");
  });
  const frameSize = formats[settings.format ?? "portrait"];
  const { width: fw, height: fh } = frameSize;
  const {
    width,
    height,
    scale: resolution,
  } = renderSize(settings.format, job.action);
  const fps = job.action === "preview" ? 15 : 30;
  const mp4 = job.mp4 && job.action !== "preview";
  const codec = mp4 ? "avc" : "vp9",
    audioCodec = mp4 ? "aac" : "opus";
  if (
    mp4 &&
    !(await canEncodeAudio("aac", {
      sampleRate: rate,
      numberOfChannels: 1,
      bitrate: 96000,
    }))
  ) {
    Reflect.set(
      globalThis,
      Symbol.for("@mediabunny/aac-encoder:workerUrl"),
      "/api/aac-worker",
    );
    const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
    registerAacEncoder();
  }
  const bitrate =
    resolution === 2 ? 24000000 : resolution === 1 ? 8000000 : 900000;
  if (
    !(await canEncodeVideo(codec, {
      width,
      height,
      bitrate,
      frameRate: fps,
    })) ||
    !(await canEncodeAudio(audioCodec, {
      sampleRate: rate,
      numberOfChannels: 1,
    }))
  )
    throw new UserError(
      mp4
        ? "This device cannot render that MP4. Uncheck Export MP4 and retry in WebM."
        : job.action === "4k"
          ? "This device cannot render WebM at this size. Try Render HD."
          : "WebM rendering is unavailable. Try Export MP4 with Render HD or a current desktop browser.",
    );
  const target = port
    ? new StreamTarget(encodeToPort(port), {
        chunked: true,
        chunkSize: 2 * 1024 * 1024,
      })
    : new BufferTarget();
  const output = new Output({
    target,
    format: mp4
      ? new Mp4OutputFormat(port ? { fastStart: false } : {})
      : new WebMOutputFormat(),
  });
  const canvas = new OffscreenCanvas(width, height),
    c = canvas.getContext("2d")!;
  c.scale(resolution, resolution);
  c.imageSmoothingQuality = "high";
  const video = new CanvasSource(canvas, { codec, bitrate });
  const audioOut = new AudioSampleSource({ codec: audioCodec, bitrate: 96000 });
  output.addVideoTrack(video, { frameRate: fps });
  output.addAudioTrack(audioOut);
  await output.start();
  const script = beats(job.draft);
  let frame = 0,
    audioIndex = 0;
  const clean =
    settings.editorial && !settings.highlight && words.length
      ? naturalCaptions(
          c,
          job,
          auto?.hook && !job.art?.hook.trim() ? words.slice(auto.count) : words,
        )
      : undefined;
  const groups = highlightGroups(words);
  let priorSource = -1,
    priorEnd = -Infinity,
    focus = job.focus / 100,
    vertical = 0.5,
    tint = 0,
    light = 1,
    stillness = 1,
    calm = 1;
  const useFaces = settings.track && settings.faces && !settings.fit;
  let detect: ReturnType<typeof faceMeter> | undefined;
  let targetX = focus,
    targetY = vertical;
  const frameCount = Math.round(duration * fps);
  const trackHead =
    job.art && isDepth(job.art.animation) ? crownTracker() : undefined;
  let starlet: StarletFrame | undefined;
  const hookFrames: (OffscreenCanvas | ImageBitmap)[] = await decodePhotos(
    job.art?.animation ?? "",
    job.art?.hookPhotos,
  );
  const board = locate(job.art?.sections ?? [], 0, duration);
  let previousPhoto: File | undefined;
  let bitmap: ImageBitmap | undefined;
  const moves = cameraMoves(clips);
  const report = cutCheck(sound, rate, words, clips);
  const inspect = sceneReview(report);
  // Capture the finished crop before text is painted. A missing optional
  // still must never invalidate an otherwise successful video export.
  let still: OffscreenCanvas | undefined;
  let captured = -1;
  for (const [clipIndex, clip] of clips.entries()) {
    const track = await inputs[clip.source].getPrimaryVideoTrack();
    if (!track) throw new UserError("Video track missing.");
    const sink = new CanvasSink(track, { poolSize: 2 });
    const last = Math.min(frameCount, Math.round(clip.until * fps));
    const stamps = Array.from(
      { length: last - frame },
      (_, i) =>
        clip.start +
        Math.max(0, ((frame + i) / fps - clip.at) / (clip.until - clip.at)) *
          clip.length,
    );
    if (!stamps.length) continue;
    const meter = analyzer();
    const grade =
      settings.grade === "auto"
        ? (clip.direction?.look ?? "auto")
        : settings.grade;
    const transition =
      settings.transition === "auto"
        ? (clip.direction?.transition ?? "auto")
        : settings.transition;

    const carry =
      settings.editorial &&
      priorSource === clip.source &&
      (!useFaces || Math.abs(clip.start - priorEnd) < 1) &&
      clip.direction?.subject === undefined;
    if (!carry) {
      focus = job.focus / 100;
      vertical = 0.5;
      tint = 0;
      light = 1;
      stillness = 1;
      calm = 1;
    }
    if (!carry) {
      detect = undefined;
      targetX = focus;
      targetY = vertical;
    }
    priorSource = clip.source;
    priorEnd = clip.start + clip.length;
    let first = true;
    const origin = await track.getFirstTimestamp();
    for await (const result of sink.canvasesAtTimestamps(
      stamps.map((t) => Math.max(t, origin)),
    )) {
      if (!result) throw new UserError("A frame could not be decoded.");
      const image = result.canvas,
        t = frame / fps;
      const close =
        !auto &&
        job.punch &&
        !settings.fit &&
        (clip.beat === 1 || clip.beat === 3);
      const move = moves[clipIndex],
        span = move.to - move.from;
      stillness += (calm - stillness) * Math.min(1, 6 / fps);
      const zoom = !close
        ? 1 +
          (auto || clip.source === 0
            ? stillness * emphasisAt(emphases, move.from, move.to, t)
            : 0)
        : !settings.editorial
          ? 1.09
          : pushIn(
              (t - move.from) / span,
              span,
              grade === "cinematic",
              move.returnWide,
            );
      const { w, h } = framing(frameSize, image, !!settings.fit, zoom);
      const interval = useFaces
        ? Math.round(fps / 3)
        : settings.editorial
          ? fps / 5
          : 3;
      if (first || frame % interval === 0) {
        const info = meter(image);
        tint += (info.cast - tint) * (first && !carry ? 1 : 0.06);
        inspect(t, t - clip.at, info.exposure, info.detail, info.motion);
        const subject = clip.direction?.subject;
        const face =
          useFaces && (w > fw + 1 || h > fh + 1)
            ? (detect ??= faceMeter())(image, t, (subject ?? job.focus) / 100)
            : undefined;
        calm = info.motion > 22 || face?.moving ? 0 : 1;
        const y = face?.y ?? info.y;
        const x =
          face?.x ??
          (subject === undefined
            ? info.x
            : first || info.x === null
              ? subject / 100
              : (0.4 * subject) / 100 + 0.6 * info.x);
        if (settings.track && x !== null && w > fw + 1) {
          const aim = Math.max(0, Math.min(1, (x * w - fw / 2) / (w - fw)));
          targetX = aim;
          if ((!useFaces && !settings.editorial) || (first && !carry))
            focus = first ? aim : focus + (aim - focus) * 0.22;
        }
        if (settings.track && y !== null && h > fh + 1) {
          const aim = Math.max(
            0,
            Math.min(1, (y * h - fh * (face ? 0.42 : 0.5)) / (h - fh)),
          );
          targetY = aim;
          if ((!useFaces && !settings.editorial) || (first && !carry))
            vertical = first ? aim : vertical + (aim - vertical) * 0.22;
        }
        const exposure = settings.editorial
          ? 1 +
            (info.brightness - 1) *
              (face && face.light > 175 && info.brightness > 1 ? 0.05 : 0.33)
          : info.brightness;
        light +=
          (exposure - light) *
          (first && !carry ? 1 : settings.editorial ? 0.065 : 0.15);
      }
      if (useFaces || settings.editorial) {
        const follow = useFaces ? pan : steadyPosition;
        focus = follow(focus, targetX, 1 / fps);
        vertical = follow(vertical, targetY, 1 / fps);
      }
      first = false;
      if (settings.fit) {
        c.fillStyle = "#111318";
        c.fillRect(0, 0, fw, fh);
      }
      c.filter =
        grade === "natural"
          ? "none"
          : grade === "bright"
            ? "brightness(1.13) saturate(1.15)"
            : grade === "cinematic"
              ? filmGrade(light)
              : "brightness(" +
                light +
                (settings.editorial ? ") contrast(1.015)" : ") contrast(1.04)");
      c.drawImage(
        image,
        (fw - w) * (settings.fit ? 0.5 : focus),
        (fh - h) * (settings.fit ? 0.5 : vertical),
        w,
        h,
      );
      c.filter = "none";
      if (grade === "auto" && settings.editorial && Math.abs(tint) > 0.12) {
        c.save();
        c.globalCompositeOperation = "soft-light";
        c.globalAlpha = 0.055 * Math.abs(tint);
        c.fillStyle = tint > 0 ? "#3080dc" : "#dc8030";
        c.fillRect(
          (fw - w) * (settings.fit ? 0.5 : focus),
          (fh - h) * (settings.fit ? 0.5 : vertical),
          w,
          h,
        );
        c.restore();
      }
      const fade =
        transition === "fade" ||
        (!settings.editorial &&
          transition === "auto" &&
          clip.length > 2.5 &&
          clip.beat > 0);
      if (fade && clip.at > 0 && t - clip.at < 0.18) {
        c.fillStyle =
          "rgba(0,0,0," + Math.min(1, 1 - (t - clip.at) / 0.18) + ")";
        c.fillRect(0, 0, fw, fh);
      }
      if (
        job.art &&
        usesPhoto(job.art.animation) &&
        hookFrames.length < 3 &&
        t >= hookFrames.length * 0.24
      ) {
        const thumb = new OffscreenCanvas(270, 480);
        const ctx = thumb.getContext("2d");
        if (ctx) {
          const sw = Math.min(width, (height * 9) / 16),
            sh = (sw * 16) / 9;
          ctx.drawImage(
            canvas,
            (width - sw) / 2,
            (height - sh) / 2,
            sw,
            sh,
            0,
            0,
            270,
            480,
          );
          hookFrames.push(thumb);
        }
      }
      if (job.art && hasPortraitLayout(job.art.animation) && !starlet) {
        const face = faceMeter()(canvas, t, 0.5);
        starlet = {
          ...starletFrame(face ?? undefined),
          span: job.art.hook.trim() ? Math.min(3, duration) : (auto?.hold ?? 3),
          ticks: job.art.hook.trim()
            ? undefined
            : words.slice(0, auto?.count ?? 0).map((word) => word.start),
        };
      }
      if (trackHead && starlet && t < (board[0]?.end ?? starlet.span ?? 3))
        starlet.crown = trackHead(canvas, t);
      const section = board.find((s) => s.end > t) ?? board.at(-1);
      if (job.art && section) {
        const elapsed = Math.max(0, t - section.begin),
          p = Math.min(0.999999, elapsed / (section.end - section.begin));
        const slot = Math.floor(p * section.section.photos.length),
          photo = section.section.photos[slot];
        if (photo !== previousPhoto) {
          bitmap?.close();
          bitmap = undefined;
          if (photo) bitmap = await createImageBitmap(photo);
          previousPhoto = photo;
        }
        paintSection(
          c,
          fw,
          fh,
          job.draft.style.fonts,
          job.art,
          { ...section, p, elapsed, slot },
          bitmap,
          settings.captionZone ?? "lower",
          hookFrames,
          starlet,
        );
      }
      if (job.cover && (!frame || (report.cover === t && captured !== t))) {
        still ??= new OffscreenCanvas(
          Math.min(width, fw),
          Math.min(height, fh),
        );
        still
          .getContext("2d")
          ?.drawImage(canvas, 0, 0, still.width, still.height);
        captured = t;
      }
      const b = script[clip.beat];
      const portion = (t - clip.at) / (clip.until - clip.at);
      const intro = job.art?.hook.trim() || (clean ? auto?.hook : "") || "";
      const opening =
        auto &&
        intro &&
        t < (job.art?.hook.trim() ? Math.min(3, duration) : auto.hold);
      if (
        auto &&
        job.art &&
        auto.accent !== undefined &&
        t >= auto.accent &&
        t < auto.accent + 1.45 &&
        !opening
      ) {
        const p = (t - auto.accent) / 1.45;
        c.save();
        c.globalAlpha = Math.min(1, p * 8, (1 - p) * 5);
        c.fillStyle = palettes[job.art.color][2];
        const y =
          settings.captionZone === "upper"
            ? 0.24
            : settings.captionZone === "middle"
              ? 0.59
              : 0.79;
        c.fillRect(
          fw * 0.36,
          fh * y,
          fw * 0.28 * Math.min(1, p * 4),
          fw * 0.005,
        );
        c.restore();
      }
      if (clean) clean(t);
      else
        captions(
          groups,
          c,
          job,
          words,
          t,
          clip.beat,
          Math.max(
            0,
            Math.min(
              1,
              (clip.originalStart - b.start + portion * clip.length) /
                (b.end - b.start),
            ),
          ),
        );
      if (
        job.art &&
        !board.length &&
        (auto && (intro || !isPhotoStyle(job.art.animation))
          ? opening
          : t < Math.min(3, duration))
      )
        title(
          c,
          fw,
          fh,
          job.draft.style.fonts,
          job.art,
          intro,
          t,
          settings.captionZone === "upper" ? 0.68 : 0.28,
          0,
          hookFrames,
          starlet,
        );
      await video.add(t, 1 / fps);
      frame++;
      const until = Math.min(sound.length, Math.round((frame * rate) / fps));
      if (until > audioIndex) {
        const sample = new AudioSample({
          format: "f32",
          numberOfChannels: 1,
          sampleRate: rate,
          timestamp: audioIndex / rate,
          data: sound.slice(audioIndex, until),
        });
        try {
          await audioOut.add(sample);
        } finally {
          sample.close();
        }
        audioIndex = until;
      }
      if (frame % 5 === 0)
        postMessage({
          progress: Math.min(99, Math.round((frame / frameCount) * 100)),
        });
    }
    if (frame !== last) throw new UserError("Incomplete video track.");
  }
  if (frame !== frameCount) throw new UserError("Incomplete timeline.");
  hookFrames.forEach((img) => {
    if ("close" in img) img.close();
  });
  bitmap?.close();
  await output.finalize();
  postMessage({
    file:
      target instanceof BufferTarget
        ? new Blob([target.buffer!], {
            type: mp4 ? "video/mp4" : "video/webm",
          })
        : undefined,
    srt: subtitles,
    report,
    still: still
      ? await still
          .convertToBlob({ type: "image/jpeg", quality: 0.94 })
          .catch(() => undefined)
      : undefined,
    duration,
  });
}
self.onmessage = async ({ data, ports }: MessageEvent<Job>) => {
  const inputs: Input[] = [];
  try {
    for (const file of data.files) inputs.push(open(file));
    await render(data, inputs, ports[0]);
  } catch (e) {
    postMessage({
      error:
        e instanceof UserError
          ? e.message
          : "Could not render this clip. Check the video format and available space, then try a shorter cut.",
    });
  } finally {
    inputs.forEach((i) => i.dispose());
  }
};
