import { test } from "node:test";
import assert from "node:assert/strict";
import { mixUnderVoice, phraseCues, steadyPosition } from "../lib/reel-finish";
import { rate, silenceRanges } from "../lib/edit";
import { momentShots } from "../lib/reel-moments";
import { cutDuration } from "../lib/reel-timeline";
const words = (s: string) =>
  s
    .split(" ")
    .map((word, i) => ({ word, start: i * 0.5, end: i * 0.5 + 0.43 }));
test("Phrase captions keep short sentences together, respect gaps and preserve every word", () => {
  const timed = words(
    "Wait for it. This is the moment that changed everything. So what?",
  );
  const cues = phraseCues(timed, (s) => s.length, 19);
  assert.deepEqual(cues[0].lines, ["Wait for it."]);
  assert.equal(cues.at(-1)?.lines[0], "So what?");
  assert.equal(
    cues.flatMap((c) => c.lines).join(" "),
    timed.map((w) => w.word).join(" "),
  );
  assert.ok(
    cues.every(
      (c, i) =>
        c.lines.length <= 2 &&
        c.lines.every((l) => l.length <= 19) &&
        (!i || c.start >= cues[i - 1].end),
    ),
  );
  const split = phraseCues(
    [...timed.slice(0, 2), ...timed.slice(5)],
    (s) => s.length,
    30,
  );
  assert.equal(split[0].lines[0], "Wait for");
  assert.ok(split[0].end < 1.5);
});
test("Close-ups follow an answer and return to the same source without dropping frames", () => {
  const moment = {
    start: 28,
    length: 17,
    title: "",
    reason: "",
    words: words("Why did I wait? Because it took three days. Now it works."),
  };
  const shots = momentShots(moment);
  assert.deepEqual(
    shots.map((s) => s.start),
    [28, 30, 32.5],
  );
  assert.equal(cutDuration(shots), 17);
  assert.equal(momentShots({ ...moment, words: [] }).length, 1);
  assert.equal(
    momentShots({
      ...moment,
      words: words("I made this today. We enjoyed it together."),
    }).length,
    1,
  );
});
test("Natural cleanup protects breaths, tightens long pauses and holds the crop on small movements", () => {
  const pcm = new Float32Array(4 * rate).fill(0.15);
  pcm.fill(0, rate, rate * 1.6);
  pcm.fill(0, rate * 2, rate * 3);
  assert.equal(silenceRanges(pcm).length, 2);
  const gaps = silenceRanges(pcm, true);
  assert.equal(gaps.length, 1);
  assert.ok(gaps[0].start > 2.2 && gaps[0].end < 2.9);
  assert.equal(steadyPosition(0.5, 0.54, 0.2), 0.5);
  assert.ok(steadyPosition(0.5, 1, 0.2) < 0.57);
});
test("Music recedes under speech and recovers without clipping the mix", () => {
  const bed = new Float32Array(rate * 4).fill(0.25);
  const voice = new Float32Array(bed.length);
  voice.fill(0.25, rate, 2 * rate);
  voice.fill(0.99, rate * 2, rate * 2 + 500);
  mixUnderVoice(voice, bed, 0.8, rate);
  assert.ok(voice[rate * 1.5] - 0.25 < 0.1);
  assert.ok(voice[rate * 3.3] > 0.17);
  assert.ok(voice.every((s) => Math.abs(s) <= 1));
});
