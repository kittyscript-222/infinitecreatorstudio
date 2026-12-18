import {
  mediaReady,
  modelReady,
  type Source,
  type LocalModel,
} from "./rough-cut";
import {
  momentPrompt,
  rankingSchema,
  ranking,
  type Moment,
} from "./reel-moments";
import { UserError } from "./user-error";

export function scanLevels(
  source: Pick<Source, "file" | "duration">,
  signal: AbortSignal,
  progress: (p: number) => void,
) {
  return new Promise<Float32Array>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./moment-worker.ts", import.meta.url));
    function close() {
      clearTimeout(timer);
      worker.terminate();
      signal.removeEventListener("abort", fail);
    }
    function fail() {
      close();
      reject(Error("Audio analysis unavailable"));
    }
    let timer = setTimeout(fail, 60000);
    signal.addEventListener("abort", fail, { once: true });
    worker.onerror = worker.onmessageerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.failed) fail();
      else if (data.levels) {
        close();
        resolve(data.levels);
      } else {
        clearTimeout(timer);
        timer = setTimeout(fail, 60000);
        progress(data.progress);
      }
    };
    worker.postMessage({ file: source.file, duration: source.duration });
  });
}

export async function review(
  source: Source,
  clips: Moment[],
  signal: AbortSignal,
  workspace?: string,
) {
  const model = (
    globalThis as typeof globalThis & { LanguageModel?: LocalModel }
  ).LanguageModel;
  const options = {
    expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
    expectedOutputs: [{ type: "text", languages: ["en"] }],
  };
  if (
    !workspace &&
    (!model ||
      !(await modelReady(
        model.availability(options),
        AbortSignal.any([signal, AbortSignal.timeout(2000)]),
      )))
  )
    return;
  const video = document.createElement("video"),
    sheet = document.createElement("canvas");
  video.muted = true;
  video.playsInline = true;
  sheet.width = 480;
  sheet.height = 144 * clips.length;
  const ctx = sheet.getContext("2d")!;
  ctx.fillRect(0, 0, 480, sheet.height);
  ctx.fillStyle = "white";
  ctx.font = "bold 18px sans-serif";
  try {
    await mediaReady(video, "loadeddata", signal, () => {
      video.src = source.url;
    });
    const scale = Math.min(160 / video.videoWidth, 120 / video.videoHeight);
    const w = video.videoWidth * scale,
      h = video.videoHeight * scale;
    for (const [i, clip] of clips.entries()) {
      for (const j of [0, 1, 2]) {
        await mediaReady(video, "seeked", signal, () => {
          video.currentTime = clip.start + clip.length * [0.06, 0.5, 0.9][j];
        });
        ctx.drawImage(
          video,
          160 * j + (160 - w) / 2,
          144 * i + (120 - h) / 2,
          w,
          h,
        );
      }
      ctx.fillText("Row " + i, 210, 144 * i + 139);
    }
  } finally {
    video.removeAttribute("src");
    video.load();
  }
  const text = JSON.stringify(
    clips.map((c) =>
      c.words
        .map((w) => w.word)
        .join(" ")
        .slice(0, 900),
    ),
  );
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(50000)]);
  if (workspace) {
    const bytes = new TextEncoder().encode(text),
      prefix = new DataView(new ArrayBuffer(4));
    prefix.setUint32(0, bytes.length, true);
    const response = await fetch("/api/reels/moments", {
      method: "POST",
      signal: timeout,
      headers: {
        "Content-Type": "application/octet-stream",
        "x-workspace": workspace,
      },
      body: new Blob([
        prefix,
        bytes,
        ctx.getImageData(0, 0, 480, sheet.height).data,
      ]),
    });
    if (!response.ok)
      throw new UserError(
        response.status === 429
          ? "Claude’s review limit was reached. Try later."
          : "Claude couldn’t review these clips. Your local picks are ready.",
      );
    return ranking({ clips: await response.json() }, clips.length);
  }
  const session = await model!.create({ ...options, signal: timeout });
  try {
    const answer = await session.prompt(
      [
        {
          role: "user",
          content: [
            { type: "text", value: momentPrompt + "\n" + text },
            { type: "image", value: sheet },
          ],
        },
      ],
      { signal: timeout, responseConstraint: rankingSchema },
    );
    return ranking(JSON.parse(answer), clips.length);
  } finally {
    session.destroy();
  }
}
