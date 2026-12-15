import test from "node:test";
import assert from "node:assert/strict";
import { moments, momentShots, ranking } from "../lib/reel-moments";
import { parseMoments, rankMoments } from "../lib/moment-provider";
import { cutDuration } from "../lib/reel-timeline";
import { importSrt } from "../lib/reel-subtitles";

test("Long takes produce bounded, disjoint edits without repeating footage", () => {
  for (const duration of [60, 65.2, 74.9, 75, 120, 600, 7200]) {
    const picks = moments(duration, new Float32Array(0), []).sort(
      (a, b) => a.start - b.start,
    );
    assert.equal(picks.length, Math.min(8, Math.round(duration / 30)));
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
