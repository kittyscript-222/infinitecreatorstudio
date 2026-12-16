import test from "node:test";
import assert from "node:assert/strict";
import {
  pickBatch,
  trimMoment,
  moments,
  momentShots,
  ranking,
} from "../lib/reel-moments";
import { parseMoments, rankMoments } from "../lib/moment-provider";
import { cutDuration } from "../lib/reel-timeline";
import { importSrt } from "../lib/reel-subtitles";

test("Long takes produce bounded, disjoint edits without repeating footage", () => {
  for (const duration of [60, 65.2, 74.9, 75, 120, 600, 7200]) {
    const picks = moments(duration, new Float32Array(0), []).sort(
      (a, b) => a.start - b.start,
    );
    assert.equal(picks.length, Math.min(20, Math.round(duration / 30)));
    picks.forEach((c, i) => {
      assert.ok(c.start >= 0 && c.start + c.length <= duration + 0.001);
      assert.ok(c.length >= 15 && c.length <= 60);
      if (i)
        assert.ok(picks[i - 1].start + picks[i - 1].length <= c.start + 0.001);
      assert.ok(Math.abs(cutDuration(momentShots(c)) - c.length) < 0.001);
    });
  }
  for (const d of [0, 59, 7201, Infinity, NaN])
    assert.deepEqual(moments(d, new Float32Array(0), []), []);
});
test("Pauses and spoken hooks affect cuts and caption time is relative to each pick", () => {
  const sound = new Float32Array(240).fill(0.1);
  sound[112] = 0;
  assert.equal(Math.max(...moments(60, sound, []).map((c) => c.start)), 28);
  const words = importSrt(
    "1\n00:00:29,000 --> 00:00:31,090\nOne.\n\n2\n00:00:32,000 --> 00:00:34,000\nWhy now?",
    60,
  );
  const clips = moments(60, sound, [], words);
  assert.equal(clips[0].title, "Why now?");
  assert.equal(clips[0].start, 31.09);
  assert.equal(clips[0].words[0].start, 32 - 31.09);
  assert.equal(clips[1].words[0].end, 31.09);
});
test("Claude can reorder but cannot introduce arbitrary source ranges", async () => {
  const row = { row: 0, title: "Demo", reason: "The result is visible." };
  for (const clips of [[row], [row, row], [row, { ...row, row: 2 }]])
    assert.throws(() => ranking({ clips }, 2));
  const header = Buffer.from('["one","two"]');
  const data = Buffer.alloc(4 + header.length + 480 * 144 * 4 * 2);
  data.writeUInt32LE(header.length);
  header.copy(data, 4);
  assert.equal(parseMoments(data.subarray(1)), undefined);
  const sheet = parseMoments(data)!;
  const result = await rankMoments(sheet, "fixture", async (_, options) => {
    assert.ok(String(options?.body).includes("image/jpeg"));
    return Response.json({
      stop_reason: "tool_use",
      content: [
        {
          type: "tool_use",
          name: "rank_reels",
          input: { clips: [{ ...row, row: 1, start: 900 }, row] },
        },
      ],
    });
  });
  assert.deepEqual(result, [{ ...row, row: 1 }, row]);
});

test("A sentence break six seconds before the nominal split can open a new reel", () => {
  const words = importSrt(
    "1\n00:00:20,000 --> 00:00:24,000\nThe story ends.\n\n2\n00:00:24,100 --> 00:00:26,000\nWhy wait?\n\n3\n00:00:26,100 --> 00:00:34,000\nHere is my answer.",
    60,
  );
  const [first] = moments(60, new Float32Array(0), [], words);
  assert.equal(first.start, 24);
  assert.equal(first.title, "Why wait? Here is my answer.");
});
test("Repeated opening takes rank below a distinct clip", () => {
  const words = [0, 30, 60].flatMap((time, i) =>
    (i < 2 ? "How do I make this work" : "An original way of looking at it")
      .split(" ")
      .map((word, j) => ({ word, start: time + j, end: time + j + 1 })),
  );
  const picks = moments(90, new Float32Array(0), [], words);
  assert.equal(picks[1].start, 60);
});
test("Trims retain whole words and rebase timestamps without mutating the source pick", () => {
  const original = {
    start: 123,
    length: 30,
    title: "A",
    reason: "B",
    words: [
      { word: "First", start: 0, end: 1 },
      { word: "Next", start: 5, end: 6 },
      { word: "Last", start: 7, end: 8 },
    ],
  };
  const cut = trimMoment(original, 5.4, 7.5);
  assert.equal(cut.start, 128);
  assert.equal(cut.length, 3);
  assert.deepEqual(cut.words, [
    { word: "Next", start: 0, end: 1 },
    { word: "Last", start: 2, end: 3 },
  ]);
  assert.equal(original.words[1].start, 5);
  assert.equal(trimMoment(original, 2, 4).words.length, 0);
  for (const [a, b] of [
    [-1, 4],
    [0, 31],
    [0, 0.5],
    [NaN, 3],
    [3, 1],
  ])
    assert.throws(() => trimMoment(original, a, b));
});

test("every candidate gets one bounded batch without extra ranking requests", () => {
  for (let total = 2; total <= 20; total++) {
    let visited = 0;
    for (let i = 0; i < pickBatch(total, 0).pages; i++) {
      const { first, last } = pickBatch(total, i);
      assert.equal(first, visited);
      assert.ok(last - first >= 2 && last - first <= 8);
      visited = last;
    }
    assert.equal(visited, total);
  }
});
