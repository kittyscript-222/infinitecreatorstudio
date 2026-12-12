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
) {
  const video = document.createElement("video"),
    canvas = document.createElement("canvas");
  const mimeType = mp4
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
  const track = canvas.captureStream(30);
  let frame = 0,
    timer = 0;
  track.addTrack(destination.stream.getAudioTracks()[0]);
  const recorder = new MediaRecorder(track, {
    mimeType,
    videoBitsPerSecond: 8000000,
  });
  try {
    await audio.resume();
    audio.createMediaElementSource(video).connect(destination);
    const ready = new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = reject;
      timer = window.setTimeout(reject, 12000);
    });
    video.src = url;
    await ready;
    clearTimeout(timer);
    if (
      !Number.isFinite(start) ||
      start < 0 ||
      start >= video.duration ||
      !video.videoWidth
    )
      throw Error("Invalid start");
    if (start > 0)
      await new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve();
        video.currentTime = start;
        timer = window.setTimeout(reject, 8000);
      });
    clearTimeout(timer);
    const end = Math.min(start + d.duration, video.duration);
    const parts: Blob[] = [],
      times = beats(d),
      { fonts, alignment, palette, size } = d.style;
    const crop = Math.max(
      canvas.width / video.videoWidth,
      canvas.height / video.videoHeight,
    );
    const w = video.videoWidth * crop,
      h = video.videoHeight * crop;
    const titles = times.map(({ text }) => {
      for (let n = size; n >= 18; n -= 2) {
        const font =
          n +
          "px " +
          (fonts === "Sans"
            ? '"Inter Variable",sans-serif'
            : fonts === "Mono"
              ? "monospace"
              : "serif");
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
    function draw() {
      const t = video.currentTime - start,
        index = times.findIndex((b) => b.end > t);
      const zoom = punch && (index === 1 || index === 3) ? 1.09 : 1;
      c.drawImage(
        video,
        (1080 - w * zoom) * (focus / 100),
        (1920 - h * zoom) / 2,
        w * zoom,
        h * zoom,
      );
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
      progress(Math.round((t * 100) / (end - start)));
    }
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(Error("Stopped")), {
        once: true,
      });
      recorder.onerror = reject;
      video.onerror = reject;
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      recorder.onstop = () => resolve();
      timer = window.setTimeout(reject, (end - start + 10) * 1000);
      function tick() {
        if (document.hidden) {
          reject(Error("Background tab"));
          return;
        }
        if (video.ended || video.currentTime >= end) {
          recorder.stop();
          return;
        }
        draw();
        frame = requestAnimationFrame(tick);
      }
      draw();
      recorder.start(1000);
      video.play().then(tick, reject);
    });
    if (!parts.length) throw Error("No data");
    download(
      new Blob(parts, { type: mimeType }),
      mp4 ? "reel.mp4" : "reel.webm",
    );
  } finally {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    if (recorder.state === "recording") recorder.stop();
    video.pause();
    video.removeAttribute("src");
    video.load();
    track.getTracks().forEach((t) => t.stop());
    await audio.close();
  }
}
