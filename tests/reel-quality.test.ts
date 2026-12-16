import test from "node:test";
import assert from "node:assert/strict";
import { defaults, instructions, rate, timeline, type Job } from "../lib/edit";
import { balanceVoice, limitPeaks } from "../lib/reel-audio";
import { openings, reviewCut } from "../lib/reel-review";
import { reelStyle } from "../lib/reel-style";
import { trimMoment } from "../lib/reel-moments";

const tone = (hz: number, amplitude: number) =>
  Float32Array.from(
    { length: rate * 2 },
    (_, i) => amplitude * Math.sin((i * 2 * Math.PI * hz) / rate),
  );
function rms(a: Float32Array) {
  const v = a.subarray(rate);
  return Math.sqrt(v.reduce((s, x) => s + x * x, 0) / v.length);
}
test("speed changes keep a 440 Hz voice reference in tune and align the captions", () => {
  for (const speed of [0.8, 1, 1.1, 1.2, 1.5]) {
    const { sound, captions } = timeline(
      {
        settings: { ...defaults, speed },
        shots: [{ source: 0, beat: 0, start: 0, length: 2 }],
        words: [{ start: 1, end: 1.7, word: "Hello" }],
      } as Job,
      tone(440, 0.3),
    );
    const crossings = sound.reduce(
      (n, x, i) => n + Number(x > 0 && sound[i - 1] <= 0),
      0,
    );
    assert.equal(sound.length, Math.round((rate * 2) / speed));
    assert.equal(captions[0].start, 1 / speed);
    assert.ok(
      Math.abs((crossings * rate) / sound.length - 440) < 3,
      String(crossings),
    );
  }
});
test("voice balance reduces rumble, lifts soft speech, preserves silence and leaves headroom", () => {
  const rumble = tone(20, 0.2),
    speech = tone(400, 0.04),
    quiet = tone(0, 0),
    loud = tone(400, 1.3);
  for (const x of [rumble, speech, quiet, loud]) balanceVoice(x);
  assert.ok(rms(rumble) < 0.08);
  assert.ok(rms(speech) > 0.04);
  assert.equal(rms(quiet), 0);
  assert.ok(loud.every((v) => Math.abs(v) <= 0.891));
  const peaks = new Float32Array([1.2, 0, -1.1]);
  limitPeaks(peaks);
  assert.ok(peaks.every((v) => Math.abs(v) <= 0.891));
});
test("a pause instruction does not reset the grade, and styles exclude recording data", () => {
  assert.deepEqual(
    instructions(
      "Balance my voice, keep my natural pauses and use minimalist captions",
    ),
    { voiceBalance: true, silence: false, editorial: true, highlight: false },
  );
  assert.deepEqual(instructions("Keep original audio"), {
    voiceBalance: false,
  });
  const preset = reelStyle.parse({
    ...defaults,
    words: ["private"],
    limit: 14,
    broll: true,
    voiceBalance: true,
  });
  assert.equal(preset.voiceBalance, true);
  for (const key of ["words", "limit", "broll", "fillers"])
    assert.ok(!(key in preset));
  assert.equal(reelStyle.safeParse({ ...defaults, speed: 50 }).success, false);
});
test("alternative openings use actual sentences with room for a payoff", () => {
  const words =
    "Welcome back. Why does this work? I tested 3 ways. Here is what I learned. And this is why."
      .split(" ")
      .map((word, i) => ({ word, start: i * 0.5, end: i * 0.5 + 0.43 }));
  const candidates = openings(words, 12);
  assert.equal(candidates[0].text, "Why does this work?");
  assert.ok(candidates.length <= 3);
  const clip = trimMoment(
    { start: 55, length: 12, title: "Demo", words, reason: "" },
    candidates[0].at,
    12,
  );
  assert.equal(clip.words[0].word, "Why");
  assert.equal(clip.start + clip.length, 67);
  assert.deepEqual(openings(words, 4), []);
  assert.deepEqual(openings([], 15), []);
  const notes = reviewCut(words, 12, { ...defaults, limit: 2 });
  assert.ok(notes.some((note) => note.includes("thought")));
  assert.ok(
    reviewCut(
      words.map((w) => ({ ...w, decision: "cut" })),
      12,
      defaults,
    )[0].includes("All timed"),
  );
});
