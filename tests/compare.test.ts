import { test } from "node:test";
import assert from "node:assert/strict";
import { describeGap, metricValue, selectPair } from "../lib/post-comparison";
import { focuses } from "../lib/follow-up";
import { localDraft } from "../lib/ai/local";
import { copySchema, requestSchema } from "../lib/ai/model";
import type { Profile } from "../lib/brand";

const post = {
  id: "a",
  title: "A workshop",
  channel: "Instagram",
  published: "2026-01-01",
  score: 5,
  rank: 1,
  reach: 100,
  likes: 8,
  saves: 6,
  comments: 2,
  shares: 0,
  engagement: 16,
};
const other = { ...post, id: "b", reach: 1000, engagement: 1.6 };

test("Compare normalizes only interactions, keeps zeroes and describes percentage point gaps", () => {
  assert.equal(metricValue(post, "reach", true), 100);
  assert.equal(metricValue(post, "engagement", true), 16);
  assert.equal(metricValue(post, "saves", true), 60);
  assert.equal(metricValue(post, "likes", false), 8);
  assert.equal(metricValue(post, "shares", true), 0);
  assert.match(
    describeGap(post, other),
    /Post B reached more people, but post A led on engagement by 14.40/,
  );
  assert.match(describeGap(post, post), /same/);
  assert.match(
    describeGap(other, { ...other, engagement: 1.6002 }),
    /less than 0.01/,
  );
});

test("Comparison survives refresh and never selects the same post twice", () => {
  const rows = [post, other];
  assert.deepEqual(selectPair(rows, "b", "b"), { a: other, b: post });
  assert.deepEqual(selectPair(rows, "removed", "a"), { a: post, b: other });
  assert.equal(selectPair([post], "b").b, undefined);
  assert.equal(selectPair([]).a, undefined);
});

const input = {
  key: "710c9131-4d62-43b0-b15e-1f68d4963ca3",
  topic: "Three ways to open a workshop",
  kind: "carousel",
  mode: "Teach",
  platform: "Instagram",
  intent: "Grow",
  count: 7,
  ai: false,
};
const profile = {
  audienceName: "New workshop leaders in education",
} as Profile;
test("Guided follow-ups apply the selected experiment while keeping short hooks and the offer", () => {
  assert.equal(
    requestSchema.safeParse({ ...input, focus: "invented" }).success,
    false,
  );
  for (const focus of focuses) {
    const request = requestSchema.parse({ ...input, focus });
    const result = copySchema.parse(localDraft(request, profile));
    assert.ok(result.lines[0].split(/\s+/).length <= 11, focus);
    assert.equal(result.lines.length, 7);
    if (focus === "comments") assert.match(result.lines.at(-1)!, /\?$/);
    if (focus === "saves") assert.match(result.lines[1], /^1\. /);
    if (focus === "shares")
      assert.match(result.lines[0], /New workshop leaders/);
    if (focus === "likes" || focus === "opening")
      assert.notEqual(result.lines[0], input.topic);
    const sell = localDraft(
      { ...request, intent: "Sell" },
      profile,
      "Workshop series",
    );
    assert.match(sell.lines.at(-1)!, /Message me about Workshop series/);
  }
});
