import test from "node:test";
import assert from "node:assert/strict";
import { audition, effectCues, effects, mixEffects } from "../lib/reel-effects";
import { rate, instructions, defaults } from "../lib/edit";
import { reelStyle } from "../lib/reel-style";
test("prioritize a cut over simultaneous captions and leave continuous shots alone", () => {
  const clips = [
    { source: 0, at: 0, start: 0, length: 1, beat: 0 },
    { source: 0, at: 1, start: 1, length: 1, beat: 0 },
    { source: 1, at: 2, start: 0, length: 1, beat: 1 },
  ];
  assert.deepEqual(effectCues(clips, [0, 0.15, 0.85, 1.9, 2.1], "Soft mix"), [
    { at: 0, sound: "Soft pop" },
    { at: 0.85, sound: "Click" },
    { at: 2, sound: "Airy whoosh" },
  ]);
  assert.deepEqual(effectCues(clips, [0.8], "Airy whoosh"), [
    { at: 2, sound: "Airy whoosh" },
  ]);
  assert.deepEqual(effectCues(clips.slice(0, 2), [], "Soft mix"), []);
});
test("the sample and mix are deterministic, muteable and bounded at cut edges", () => {
  for (const fx of effects) {
    const samples = audition(fx, 40, rate);
    assert.ok(
      samples.some((v) => Math.abs(v) > 0.01),
      fx,
    );
    assert.deepEqual(samples, audition(fx, 40, rate));
    assert.ok(audition(fx, 0, rate).every((v) => !v));
  }
  const full = new Float32Array(rate).fill(0.99);
  const cues = effectCues([], [0, 0.99], "Click");
  mixEffects(full, rate, cues, 100, []);
  assert.ok(full.every((v) => Math.abs(v) <= 1));
  const speech = new Float32Array(rate),
    quiet = speech.slice();
  mixEffects(quiet, rate, cues, 80, []);
  mixEffects(speech, rate, cues, 80, [{ word: "Hi", start: 0, end: 1 }]);
  const peak = (a: Float32Array) =>
    a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(peak(speech) > 0 && peak(speech) < peak(quiet));
});
test("effect preferences preserve the music level and accept explicit requests", () => {
  const p = reelStyle.parse({
    ...defaults,
    ...instructions("Soft pops, clicks and airy whooshes"),
    effectVolume: 35,
  });
  assert.equal(p.effect, "Soft mix");
  assert.equal(p.accents, true);
  assert.equal(p.volume, defaults.volume);
  assert.equal(p.effectVolume, 35);
  assert.equal(instructions("no sound effects").accents, false);
  assert.equal(reelStyle.safeParse({ ...p, effectVolume: 140 }).success, false);
});
