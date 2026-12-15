import test from "node:test";
import assert from "node:assert/strict";
import { strategy, learningFocus, firstHook } from "../lib/strategy";
import { queueRecording, takeRecording } from "../app/recording";
import { GET } from "../app/api/cron/delivery/route";
test("daily strategy prioritizes established samples and learns within a single channel and format", () => {
  const now = new Date("2026-01-12");
  const rows = Array.from({ length: 8 }, (_, i) => ({
    id: String(i),
    title: "Topic",
    reach: 200,
    likes: i < 4 ? 30 : 10,
    shares: 0,
    saves: i ? 10 : 0,
    comments: 0,
    platform: "Instagram",
    format: i < 4 ? "Reel" : "Carousel",
    published: new Date(+now - (i + 2) * 86400000),
  }));
  const result = strategy([...rows, { ...rows[0], id: "tiny", reach: 1 }], now);
  assert.equal(result?.winner.id, "1");
  assert.equal(result?.format, "Reel");
  assert.equal(learningFocus(rows, "Instagram", "reel", now), "saves");
  assert.equal(learningFocus(rows, "TikTok", "reel", now), undefined);
  assert.equal(
    learningFocus(rows.slice(1), "Instagram", "reel", now),
    undefined,
  );
  assert.equal(strategy([], now), undefined);
  assert.equal(firstHook("..."), "");
});
test("recordings transfer once only inside the selected profile", () => {
  queueRecording("a", "sample");
  assert.equal(takeRecording("b"), undefined);
  queueRecording("a", "sample");
  assert.equal(takeRecording("a"), "sample");
  assert.equal(takeRecording("a"), undefined);
});
test("delivery cron rejects missing authorization", async () => {
  assert.equal(
    (await GET(new Request("https://example.test/api/cron/delivery"))).status,
    401,
  );
});
