import { mediaReady } from "./rough-cut";
import { beatRole, canvasTypeface, prepareTypeface } from "./typefaces";
import { beats, type Draft } from "./ai/model";
import { download } from "./render";
// Real-time encoding keeps original footage off the server.
export async function encode(
  url: string,
  d: Draft,
  start: number,
  progress: (s: number) => void,
  signal: AbortSignal,
  focus = 50,
  punch = false,
  mp4 = false,
  sequence = [{ url, start, length: d.duration }],
  preview?: HTMLCanvasElement,
  scriptless = false,
) {
  await prepareTypeface(d.style.fonts);
  const video = document.createElement("video"),
    canvas = preview ?? document.createElement("canvas");
  const mimeType = preview
    ? "preview"
    : mp4
      ? MediaRecorder.isTypeSupported("video/mp4;codecs=avc1.42E028,mp4a.40.2")
        ? "video/mp4;codecs=avc1.42E028,mp4a.40.2"
        : undefined
      : ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus"].find((t) =>
          MediaRecorder.isTypeSupported(t),
        );
  if (!mimeType) throw Error("Unsupported encoder");
  video.playsInline = true;
  canvas.width = 1080;
  canvas.height = 1920;
  const c = canvas.getContext("2d")!,
    audio = new AudioContext(),
    destination = audio.createMediaStreamDestination();
  const track = preview ? undefined : canvas.captureStream(30);
  let frame = 0,
    timer = 0;
  track?.addTrack(destination.stream.getAudioTracks()[0]);
  const recorder =
    track &&
    new MediaRecorder(track, {
      mimeType,
      videoBitsPerSecond: 8000000,
    });
  try {
    await audio.resume();
    audio
      .createMediaElementSource(video)
      .connect(preview ? audio.destination : destination);
    let offset = 0;
    const total = sequence.reduce((sum, s) => sum + s.length, 0);
    const parts: Blob[] = [],
      times = beats(d),
      { fonts, alignment, palette, size } = d.style;
    const titles = times.map(({ text }, i) => {
      for (let n = size; n >= 18; n -= 2) {
        const fallback =
          n +
          "px " +
          (fonts === "Sans"
            ? '"Inter Variable",sans-serif'
            : fonts === "Mono"
              ? "monospace"
              : "serif");
        const font = canvasTypeface(
          fonts,
          n,
          fallback,
          beatRole(i, times.length),
        );
        c.font = font;
        const lines = [""];
        for (const word of text.trim().split(/\s+/)) {
          const line = (lines.at(-1) + " " + word).trim();
          if (c.measureText(line).width <= 832) lines[lines.length - 1] = line;
          else {
            if (lines.at(-1)) lines.push("");
            for (const ch of word) {
              if (c.measureText(lines.at(-1) + ch).width > 832) lines.push("");
              lines[lines.length - 1] += ch;
            }
          }
        }
        if (lines.length * n * 1.18 < 950) return { lines, font, n };
      }
      throw Error("Caption too long");
    });
    function draw(t: number) {
      const crop = Math.max(1080 / video.videoWidth, 1920 / video.videoHeight);
      const w = video.videoWidth * crop,
        h = video.videoHeight * crop;
      const index = times.findIndex((b) => b.end > t);
      const zoom = punch && (index === 1 || index === 3) ? 1.09 : 1;
      c.drawImage(
        video,
        (1080 - w * zoom) * (focus / 100),
        (1920 - h * zoom) / 2,
        w * zoom,
        h * zoom,
      );
      if (!scriptless) {
        const { lines, n, font } = titles[index < 0 ? 4 : index];
        const y = 1570 - lines.length * n * 1.18;
        c.fillStyle = palette[1] + "e6";
        c.beginPath();
        c.roundRect(86, y - 30, 908, 1600 - y, 28);
        c.fill();
        c.font = font;
        c.fillStyle = palette[0];
        c.textAlign = alignment;
        lines.forEach((l, j) =>
          c.fillText(
            l,
            alignment === "left" ? 124 : 540,
            y + n * (j * 1.18 + 0.9),
          ),
        );
      }
      progress(Math.min(100, Math.round((t * 100) / total)));
    }
    if (recorder)
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
    for (const shot of sequence) {
      signal.throwIfAborted();
      if (video.src !== shot.url)
        await mediaReady(video, "loadeddata", signal, () => {
          video.src = shot.url;
        });
      if (
        !Number.isFinite(shot.start) ||
        shot.start < 0 ||
        shot.start >= video.duration ||
        !video.videoWidth
      )
        throw Error("Invalid start");
      if (video.currentTime !== shot.start)
        await mediaReady(video, "seeked", signal, () => {
          video.currentTime = shot.start;
        });
      const end = Math.min(shot.start + shot.length, video.duration);
      signal.throwIfAborted();
      await new Promise<void>((resolve, reject) => {
        function cleanup() {
          clearTimeout(timer);
          cancelAnimationFrame(frame);
          video.pause();
          signal.removeEventListener("abort", fail);
          video.onerror = null;
        }
        function fail() {
          cleanup();
          reject(Error("Playback interrupted"));
        }
        signal.addEventListener("abort", fail, { once: true });
        video.onerror = fail;
        if (recorder) recorder.onerror = fail;
        timer = window.setTimeout(fail, (shot.length + 10) * 1000);
        function tick() {
          if (document.hidden || signal.aborted) {
            fail();
            return;
          }
          if (video.ended || video.currentTime >= end) {
            cleanup();
            recorder?.pause();
            resolve();
            return;
          }
          draw(offset + video.currentTime - shot.start);
          frame = requestAnimationFrame(tick);
        }
        draw(offset);
        if (recorder?.state === "inactive") recorder.start(1000);
        else recorder?.resume();
        video.play().then(tick, fail);
      });
      offset += shot.length;
    }
    if (!recorder) return;
    await new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = reject;
      timer = window.setTimeout(reject, 10000);
      recorder.stop();
    });
    signal.throwIfAborted();
    if (!parts.length) throw Error("No data");
    download(
      new Blob(parts, { type: mimeType }),
      mp4 ? "reel.mp4" : "reel.webm",
    );
  } finally {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    if (recorder && recorder.state !== "inactive") recorder.stop();
    video.pause();
    video.removeAttribute("src");
    video.load();
    track?.getTracks().forEach((t) => t.stop());
    destination.stream.getTracks().forEach((t) => t.stop());
    await audio.close();
  }
}
