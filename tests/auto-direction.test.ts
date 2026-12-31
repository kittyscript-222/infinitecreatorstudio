import { test } from "node:test";
import assert from "node:assert/strict";
import { direction } from "../lib/auto-direction";
test("an opening uses the speaker's words and accents respect cuts", () => {
  const words = ["Why", "this", "works.", "First", "step", "Instead"].map(
    (word, i) => ({
      word,
      start: [0.1, 0.45, 0.9, 4, 6, 10][i],
      end: [0.4, 0.8, 1.3, 4.3, 6.3, 10.3][i],
    }),
  );
  const plan = direction(words, new Float32Array(1500), 100, 15, [0, 4.3]);
  assert.equal(plan.hook, "Why this works.");
  assert.equal(plan.count, 3);
  assert.equal(plan.accent, 4);
  assert.deepEqual(plan.beats, [6.3]);
});
test("audio changes guide punch-ins without inventing speech", () => {
  const pcm = new Float32Array(1500);
  assert.deepEqual(direction([], pcm, 100, 15, []).beats, []);
  pcm.fill(0.45, 400, 420);
  pcm.fill(0.45, 520, 540);
  const plan = direction([], pcm, 100, 15, []);
  assert.equal(plan.hook, "");
  assert.deepEqual(plan.beats, [4.1]);
});

test("a single timed subtitle stays on its own cue", () => {
  const edit = direction(
    [{ word: "Crimson", start: 0.35, end: 1.2 }],
    new Float32Array(200),
    100,
    2,
    [0],
  );
  assert.equal(edit.count, 0);
  assert.equal(edit.hook, "");
});
