import test from "node:test";
import assert from "node:assert/strict";
import {
  recommend,
  analyzeReel,
  applyPrompt,
  parsePrompt,
  formatPrompt,
  sampleFrame,
  suggest,
} from "../lib/reference-reel";
import { makeSections, sectionSchema } from "../lib/reel-art";
test("reference cuts produce editable, round-tripping prompt lines", () => {
  const frame = (n: number) => new Uint8ClampedArray(54 * 96 * 4).fill(n);
  const a = sampleFrame(0.1, frame(20));
  const b = sampleFrame(0.8, frame(20), a);
  const c = sampleFrame(1.2, frame(178), b);
  const d = sampleFrame(2, frame(178), c);
  const beats = suggest([a, b, c, d], 3);
  assert.deepEqual(
    beats.map((b) => b.duration),
    [1.2, 1.8],
  );
  assert.deepEqual(parsePrompt(formatPrompt(beats)), beats);
  assert.ok(suggest([a], 220).length <= 20);
});
test("prompt controls actual motion without printing directions or dropping existing sections", () => {
  const base = makeSections("Opening\nBody", 15);
  const p =
    "1s · Top text · Zoom in · Magazine cover\n3s · Bottom text · Still · None";
  const board = applyPrompt(p, base, 2);
  assert.equal(board.length, 2);
  assert.equal(board[0].text, "Opening");
  assert.equal(board[0].graphic, "Magazine cover");
  assert.equal(board[1].position, "Bottom");
  assert.equal(board[1].duration, 3);
  assert.equal(board[0].motion, "Zoom in");
  const longer = applyPrompt(p, base, 5);
  assert.equal(longer[4].photos, base[4].photos);
  longer.forEach((s) => sectionSchema.parse(s));
  assert.throws(() => parsePrompt("7s · Top text · Still · Unavailable"));
  assert.throws(() => parsePrompt(Array(21).fill(p).join("\n")));
});
test("strokes in the lower third suggest bottom text", () => {
  const pixels = new Uint8ClampedArray(54 * 96 * 4);
  for (let y = 70; y < 83; y++)
    for (let x = 5; x < 48; x += 4)
      pixels.fill(255, 4 * (54 * y + x), 4 * (54 * y + x + 1));
  assert.equal(suggest([sampleFrame(0.5, pixels)], 1)[0].position, "Bottom");
});
test("video analyzer handles success, decode error, cancellation and releases the video", async () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "document");
  let released = 0,
    broken = false;
  class Video extends EventTarget {
    duration = 3;
    videoWidth = 320;
    set src(_url: string) {
      queueMicrotask(() =>
        this.dispatchEvent(new Event(broken ? "error" : "loadedmetadata")),
      );
    }
    set currentTime(_t: number) {
      queueMicrotask(() => this.dispatchEvent(new Event("seeked")));
    }
    removeAttribute() {
      released++;
    }
    load() {}
  }
  const doc = {
    createElement: (tag: string) =>
      tag === "video"
        ? new Video()
        : {
            getContext: () => ({
              drawImage() {},
              getImageData: () => ({
                data: new Uint8ClampedArray(54 * 96 * 4),
              }),
            }),
          },
  };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: doc,
  });
  try {
    const file = new File(["test"], "test.webm");
    let percent = 0;
    const prompt = await analyzeReel(
      file,
      new AbortController().signal,
      (v) => (percent = v),
    );
    assert.equal(percent, 100);
    assert.equal(parsePrompt(prompt)[0].duration, 3);
    const ctrl = new AbortController();
    await assert.rejects(analyzeReel(file, ctrl.signal, () => ctrl.abort()));
    broken = true;
    await assert.rejects(
      analyzeReel(file, new AbortController().signal, () => {}),
    );
    assert.equal(released, 3);
  } finally {
    if (old) Object.defineProperty(globalThis, "document", old);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("reference style adapts to color and timing without using an unapproved font", () => {
  const pixels = new Uint8ClampedArray(54 * 96 * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels[i] = 80;
  const frames = [sampleFrame(0.1, pixels)];
  const fast = recommend(frames, suggest(frames, 1));
  assert.equal(fast.palette, "Espresso");
  assert.equal(fast.animation, "Pop");
  const slow = recommend(frames, suggest(frames, 5));
  assert.equal(slow.animation, "Fade");
  assert.notEqual(slow.font, fast.font);
});
