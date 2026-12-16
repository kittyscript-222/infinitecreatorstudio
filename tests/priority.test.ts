import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { issueReview, readReview } from "../lib/client-review";
import { leaders, youtubeRows, safePostLink } from "../lib/trend-signals";
import { highlightGroups } from "../lib/reel-finish";
import { tierFor } from "../lib/pricing";
import { plans } from "../lib/commerce/plans";
test("client grants are opaque, tamper resistant and expire at 72 hours", () => {
  process.env.AUTH_SECRET = randomUUID();
  const grant = {
    user: randomUUID(),
    workspace: randomUUID(),
    piece: randomUUID(),
    sequence: 5,
  };
  const token = issueReview(grant, 1);
  assert.equal(readReview(token, 2)?.piece, grant.piece);
  assert.equal(readReview(token, 72 * 3600000 + 1), undefined);
  assert.equal(readReview("XX" + token.slice(2), 2), undefined);
  assert.equal(token.includes(grant.user), false);
});
test("tier credits and managed brands follow billing period", () => {
  for (const [name, brands, credits] of [
    ["STUDIO", 1, 300],
    ["PRO", 5, 1200],
    ["ELITE", 15, 3000],
  ] as const) {
    assert.equal(tierFor(name + "_YEAR")?.brands, brands);
    assert.equal(tierFor(name + "_MONTH")?.automatic, name !== "STUDIO");
    assert.equal(
      plans().find((p) => p.key === name + "_YEAR")?.credits,
      12 * credits,
    );
    assert.equal(
      plans().find((p) => p.key === name + "_MONTH")?.credits,
      credits,
    );
  }
});
test("measured posts exclude future, stale and missing reach data", () => {
  const now = Date.now();
  const p = {
    id: "1",
    published: new Date(now),
    title: "test",
    format: "reel",
    reach: 100,
    likes: 5,
    saves: 5,
    shares: 1,
    comments: 0,
    platform: "Instagram",
  };
  assert.deepEqual(
    leaders(
      [
        p,
        { ...p, published: new Date(now + 1) },
        { ...p, published: new Date(0) },
        { ...p, reach: 0 },
        { ...p, id: "2", likes: 20 },
      ],
      now,
    ).map((v) => v.interactions),
    [26, 11],
  );
  assert.equal(safePostLink("https://instagram.com.bad.example/"), undefined);
  assert.equal(safePostLink("javascript:bad"), undefined);
  const video = {
    id: "12345678901",
    snippet: {
      title: "Example",
      channelTitle: "Studio",
      publishedAt: new Date().toISOString(),
    },
    statistics: { viewCount: "411" },
  };
  const rows = youtubeRows({ items: [video, { ...video, id: "bad" }] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].viewCount, 411);
  assert.equal(rows[0].likeCount, undefined);
});
test("highlight captions hold over short gaps and break on pauses and punctuation", () => {
  const group = highlightGroups(
    ["Ready?", "Try", "this", "today"].map((word, i) => ({
      word,
      start: i === 3 ? 2 : i * 0.3,
      end: i === 3 ? 2.2 : i * 0.3 + 0.2,
    })),
  );
  assert.deepEqual(
    group.map((g) => g.first),
    [0, 1, 1, 3],
  );
  assert.equal(group[1].until, 0.6);
  assert.ok(group[2].until < 1);
});
