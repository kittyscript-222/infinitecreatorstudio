import test from "node:test";
import assert from "node:assert/strict";
import { faces, followFace } from "../lib/face-frame";
import { pan, pushIn, filmGrade } from "../lib/camera";
import { reelStyle } from "../lib/reel-style";
import { defaults, instructions } from "../lib/edit";
import { learnedOpenings } from "../lib/voice-patterns";
test("framing keeps the chosen presenter through dropouts then reacquires", () => {
  const follow = followFace();
  const left = { x: 0.23, y: 0.45, size: 0.22, votes: 6 },
    right = { ...left, x: 0.82, votes: 8 };
  assert.equal(follow([left, right], 0, 0.2), left);
  assert.equal(follow([right], 0.33, 0.8), left);
  const moved = { ...left, x: 0.31 };
  assert.equal(follow([right, moved], 0.67, 0.82), moved);
  assert.equal(follow([], 1.2, 0.2), moved);
  assert.equal(follow([], 1.7, 0.2), undefined);
  assert.equal(follow([right], 2, 0.2), right);
  assert.equal(followFace()([left, right], 0, 0.86), right);
});
test("flat, undersized and malformed frames have no face target", () => {
  for (const [w, h] of [
    [208, 117],
    [10, 10],
    [0, 0],
  ])
    assert.deepEqual(
      faces(new Uint8ClampedArray(w * h * 4).fill(164), w, h),
      [],
    );
  assert.deepEqual(faces(new Uint8ClampedArray(8), 208, 100), []);
});
test("camera movement has a dead band and similar preview and export timing", () => {
  assert.equal(pan(0.5, 0.51, 0.1), 0.5);
  const travel = (fps: number) =>
    Array.from({ length: fps }).reduce<number>(
      (x) => pan(x, 0.8, 1 / fps),
      0.2,
    );
  assert.ok(Math.abs(travel(15) - travel(30)) < 0.01);
  assert.ok(travel(30) > 0.74);
  assert.equal(pushIn(0.5, 1, true), 1);
  assert.equal(pushIn(0, 3, true), 1);
  assert.equal(pushIn(1, 3, true), 1.07);
  assert.match(filmGrade(1.3), /brightness\(1.12\)/);
});
test("face command enables tracking, survives style save and can be undone", () => {
  const settings = reelStyle.parse({
    ...defaults,
    track: false,
    ...instructions("Follow my face"),
  });
  assert.equal(settings.track, true);
  assert.equal(settings.faces, true);
  assert.equal(instructions("disable face tracking").faces, false);
  assert.equal(reelStyle.parse(defaults).faces, undefined);
});
test("opening techniques require consent and majority support, no raw lines or identifiers sent", async () => {
  const pairs = Array.from({ length: 3 }, (_, id) => ({
    id: "sensitive" + id,
    before: "private line",
    after: "What happened?",
  }));
  const consent = {
    learnEdits: true,
    memory: { autoOpenings: true, useAI: true },
  };
  for (const settings of [
    { ...consent, avatar: "specific" },
    { ...consent, learnEdits: false },
    { ...consent, rewriting: true },
    { ...consent, memory: null },
    { ...consent, memory: { useAI: true } },
    { ...consent, memory: { useAI: false, autoOpenings: true } },
  ]) {
    assert.equal(
      await learnedOpenings(settings, async () => {
        throw Error("Should not read history");
      }),
      undefined,
    );
  }
  assert.deepEqual(await learnedOpenings(consent, async () => pairs), [
    "Open with a direct question.",
  ]);
  assert.equal(
    await learnedOpenings(consent, async () => pairs.slice(1)),
    undefined,
  );
  assert.equal(
    await learnedOpenings(consent, async () => [
      ...pairs,
      ...pairs.map((p) => ({ ...p, id: p.id + "b", after: "A statement." })),
    ]),
    undefined,
  );
});
