import { modelReady, sceneFrames } from "../lib/rough-cut";
import test from "node:test";
import assert from "node:assert/strict";
import { beats, type Draft } from "../lib/ai/model";
import { plan, quality, quickPlan, montageBeats } from "../lib/rough-cut";

function source(duration: number) {
  return {
    name: "example",
    url: "blob:example",
    duration,
    samples: [
      { time: 0, quality: 0, image: "" },
      { time: duration / 2, quality: 40, image: "" },
    ],
  };
}
const beat = { start: 0, end: 3, text: "Intro" };
test("every reel preset covers all five beats including the 15s example", () => {
  for (const duration of [15, 30, 45, 60]) {
    const timing = beats({
      duration,
      lines: ["a", "b", "c", "d", "e"],
    } as Draft);
    assert.ok(timing.every((b) => b.end > b.start));
    const clips = [source(2.5), source(8)];
    const cuts = plan(clips, timing);
    assert.equal(new Set(cuts.map((c) => c.beat)).size, 5);
    assert.equal(
      cuts.reduce((n, s) => n + s.length, 0),
      duration,
    );
    assert.ok(
      cuts.every(
        (c) =>
          c.start >= 0 &&
          c.length > 0 &&
          c.start + c.length <= clips[c.source].duration,
      ),
    );
  }
});
test("prefers clear frames, rotates sources, respects model selections", () => {
  const clips = [source(10), source(10)];
  const cut = plan(clips, [beat, beat]);
  assert.equal(cut[0].start, 3.5);
  assert.notEqual(cut[1].source, cut[0].source);
  assert.equal(plan(clips, [beat], [3])[0].source, 1);
  assert.deepEqual(plan(clips, [beat], [999]), plan(clips, [beat]));
  assert.ok(
    quality(Uint8ClampedArray.of(130, 130, 130, 255), 1) >
      quality(new Uint8ClampedArray(4), 1),
  );
});
test("short clips fill the beat without seeking outside the source", () => {
  assert.deepEqual(
    plan([source(1.25)], [beat]).map((c) => c.length),
    [1.25, 1.25, 0.5],
  );
  assert.throws(() => plan([source(Infinity)], [beat]));
});

test("quick cut keeps a continuous take in order across timing slots", () => {
  const timing = [beat, { start: 3, end: 7, text: "Detail" }];
  const cut = quickPlan([source(8)], timing);
  assert.deepEqual(
    cut.map((s) => [s.start, s.length]),
    [
      [0, 3],
      [3, 4],
    ],
  );
  assert.deepEqual(
    quickPlan([source(5)], timing).map((s) => [s.start, s.length]),
    [
      [0, 3],
      [3, 2],
    ],
  );
  assert.throws(() => quickPlan([source(0)], timing));
});
test("quick cut uses visual scoring for multiple files", () => {
  const clips = [source(10), source(9)];
  const timing = [beat, { start: 3, end: 7, text: "Detail" }];
  assert.deepEqual(quickPlan(clips, timing), plan(clips, timing));
});

test("quick montages respect AI picks and never use the same footage twice", () => {
  const timing = [
    beat,
    { start: 3, end: 7, text: "Detail" },
    { start: 7, end: 15, text: "Close" },
  ];
  const clips = [source(4), source(5)];
  const direction = {
    subject: 82,
    look: "bright",
    transition: "fade",
  } as const;
  const shots = quickPlan(clips, timing, [3], [direction]);
  assert.equal(shots[0].source, 1);
  assert.deepEqual(shots[0].direction, direction);
  assert.equal(
    shots.reduce((n, s) => n + s.length, 0),
    9,
  );
  for (const [i, s] of shots.entries()) {
    assert.ok(s.start >= 0 && s.start + s.length <= clips[s.source].duration);
    assert.ok(
      shots
        .slice(0, i)
        .every(
          (p) =>
            s.source !== p.source ||
            s.start >= p.start + p.length ||
            p.start >= s.start + s.length,
        ),
    );
  }
  assert.ok(quickPlan([source(16)], timing, [], [], true)[0].start > 0);
  assert.ok(
    montageBeats(timing, "beach").every(
      (b) => b.text.includes("beach") && b.text.length <= 240,
    ),
  );
});

test("model discovery respects cancellation and does not request downloads", async () => {
  const c = new AbortController();
  assert.ok(await modelReady(Promise.resolve("available"), c.signal));
  assert.ok(!(await modelReady(Promise.resolve("downloadable"), c.signal)));
  const pending = modelReady(new Promise<string>(() => {}), c.signal);
  c.abort();
  assert.equal(await pending, false);
});

test("scene matching samples each third and keeps the best frame in each", () => {
  const frames = [99, 100, 98, 20, 45, 22, 60, 23, 15].map((quality, time) => ({
    quality,
    time,
    image: "",
  }));
  const reversed = [...frames].reverse();
  assert.deepEqual(sceneFrames(reversed), [frames[1], frames[4], frames[6]]);
  assert.equal(reversed[0].time, 8);
  assert.deepEqual(sceneFrames(frames.slice(0, 3)), frames.slice(0, 3));
  assert.deepEqual(sceneFrames([]), []);
});
