import test from "node:test";
import assert from "node:assert/strict";
import { cameraMoves, pushIn } from "../lib/camera";
import { limitPeaks, softenJoin } from "../lib/reel-audio";
import { mixUnderVoice, phraseCues } from "../lib/reel-finish";
import { rate, defaults, syncCuts, timeline, type Job } from "../lib/edit";
import { assembledTranscript, moments } from "../lib/reel-moments";

test("A question and its answer survive together beyond the nominal split window", () => {
  const words = Array.from({ length: 90 }, (_, i) => ({
    word:
      i === 29
        ? "happened?"
        : i === 30
          ? "Because"
          : i === 40
            ? "worked."
            : i === 41
              ? "How"
              : i === 60
                ? "finished."
                : "detail",
    start: i,
    end: i + 0.9,
  }));
  const picks = moments(90, new Float32Array(), [], words).sort(
    (a, b) => a.start - b.start,
  );
  assert.equal(picks.length, 3);
  assert.equal(picks[0].words.at(-1)?.word, "worked.");
  assert.equal(picks[1].words[0].word, "How");
  assert.equal(picks[2].words.length, 29);
  assert.deepEqual(
    picks.flatMap((c) => c.words.map((w) => w.word)),
    words.map((w) => w.word),
  );
  for (const pick of picks) {
    assert.ok(pick.length >= 15 && pick.length <= 60);
    assert.ok(pick.words.every((w) => w.start >= 0 && w.end <= pick.length));
  }
});

test("A full line doesn't force the final word into a separate flash", () => {
  const words = "one two red six ten cat dog sky sun"
    .split(" ")
    .map((word, i) => ({ word, start: i * 0.27, end: i * 0.27 + 0.24 }));
  const cues = phraseCues(words, (s) => s.length, 15);
  assert.equal(cues.length, 2);
  assert.ok(cues.every((c) => c.lines.join(" ").split(" ").length >= 3));
  assert.equal(cues[0].end, cues[1].start);
  assert.equal(
    cues.flatMap((c) => c.lines).join(" "),
    words.map((w) => w.word).join(" "),
  );
});

test("A cutaway can follow a music hit while the speaking picture stays locked to the voice", () => {
  const shots = [
    { source: 0, beat: 0, start: 0, length: 1 },
    { source: 1, beat: 1, start: 3, length: 1 },
    { source: 0, beat: 2, start: 2, length: 1 },
  ];
  const words = [
    { word: "voice", start: 0.3, end: 0.85 },
    { word: "back", start: 2.1, end: 2.55 },
  ];
  const make = () =>
    timeline(
      { shots, words, settings: defaults } as Job,
      new Float32Array(3 * rate),
    ).clips;
  const dialogue = make();
  syncCuts(dialogue, [1.1, 1.9], words);
  assert.deepEqual(dialogue, make());
  const cutaway = make();
  syncCuts(cutaway, [1.1, 1.9], words, true);
  assert.equal(cutaway[1].at, 1.1);
  assert.equal(cutaway[1].until, 1.9);
  for (const c of [cutaway[0], cutaway[2]]) {
    assert.equal(c.start, c.at);
    assert.equal(c.length, c.until - c.at);
  }
});

test("Natural edit protects quiet spoken words and respects manual deletions", () => {
  const pcm = new Float32Array(4 * rate).fill(0.18);
  pcm.fill(0.002, rate, 3 * rate);
  const job = {
    settings: { ...defaults, editorial: true, silence: true },
    shots: [{ source: 0, beat: 0, start: 0, length: 4 }],
    words: [{ word: "whisper", start: 1.4, end: 2.6 }],
  } as Job;
  const keep = timeline(job, pcm);
  assert.equal(keep.captions[0].word, "whisper");
  assert.equal(keep.duration, 4);
  job.words[0].decision = "cut";
  assert.equal(timeline(job, pcm).captions.length, 0);
});

test("An isolated peak no longer turns down an entire recording", () => {
  const sound = new Float32Array(rate * 3).fill(0.25);
  sound[rate] = 2;
  limitPeaks(sound);
  assert.ok(sound[rate] <= 0.891);
  assert.equal(sound[rate / 2], 0.25);
  assert.ok(sound[rate * 2] > 0.249);
  assert.ok(sound[rate - 40] < sound[rate - 300]);
  const join = new Float32Array(900).fill(0.45);
  join.fill(-0.45, 450);
  softenJoin(join, 450);
  assert.ok(Math.abs(join[449] - join[450]) < 0.001);
  assert.ok(join[200] > 0.44 && join[700] < -0.44);
});

test("Music is down before dialogue and stays down across syllable gaps", () => {
  const sound = new Float32Array(rate * 3);
  sound.fill(0.2, rate, Math.round(1.2 * rate));
  sound.fill(0.2, Math.round(rate * 1.35), rate * 2);
  mixUnderVoice(sound, new Float32Array(sound.length).fill(0.25), 0.8, rate);
  assert.ok(sound[rate - 1] < 0.08);
  assert.ok(sound[Math.round(1.28 * rate)] < 0.08);
  assert.ok(sound[Math.round(0.7 * rate)] > 0.19);
});

test("A push-in spans removed pauses, holds, and releases before a return to the same angle", () => {
  const [first, next] = cameraMoves([
    { source: 0, beat: 1, at: 0, until: 1.5, start: 0, length: 1.5 },
    { source: 0, beat: 1, at: 1.5, until: 3, start: 2, length: 1.5 },
    { source: 0, beat: 2, at: 3, until: 4, start: 3.5, length: 1 },
  ]);
  assert.deepEqual(first, { from: 0, to: 3, returnWide: true });
  assert.equal(first, next);
  const zoom = (p: number) => pushIn(p, 3, false, first.returnWide);
  assert.equal(zoom(0), 1);
  assert.equal(zoom(0.5), 1.08);
  assert.equal(zoom(1), 1);
  assert.ok(zoom(0.99) - 1 < 0.001);
});

test("Device captions can guide a second pass only with complete coverage", () => {
  const picks = moments(90, new Float32Array(), []).sort(
    (a, b) => b.start - a.start,
  );
  for (const c of picks)
    c.words = [
      { word: "Take", start: 0.2, end: 1 },
      { word: "two.", start: c.length - 1, end: c.length + 0.1 },
    ];
  const words = assembledTranscript(picks, 90);
  assert.deepEqual(
    words.map((w) => w.start),
    [0.2, 29, 30.2, 59, 60.2, 89],
  );
  assert.equal(words.at(-1)?.end, 90);
  assert.equal(picks[0].start, 60);
  assert.deepEqual(assembledTranscript(picks.slice(1), 90), []);
  assert.deepEqual(assembledTranscript([picks[0], picks[2]], 90), []);
  picks[1].words = [];
  assert.deepEqual(assembledTranscript(picks, 90), []);
});
