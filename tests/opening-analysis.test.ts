import { test } from "node:test";
import assert from "node:assert/strict";
import { openingAnalysis } from "../lib/opening-analysis";
const post = {
  title: "Three ways to open a workshop",
  id: "one",
  reach: 100,
  likes: 7,
  comments: 0,
  shares: 0,
  saves: 0,
  format: "Carousel",
  platform: "Instagram",
  published: new Date("2026-01-01"),
  sourceConnection: "account",
};
const now = +new Date("2026-02-01");
test("Opening comparisons use median rates from independent posts on the same account, format and network", () => {
  const rows = [
    "5 steps to prepare",
    "Two quick tips",
    "3 ideas for spring",
    "News",
    "My first workshop",
    "Why did this work?",
  ].map((title, i) => ({
    ...post,
    id: String(i),
    title,
    likes: [7, 10, 80, 3, 2, 6][i],
  }));
  assert.match(
    openingAnalysis(post, [post, ...rows], now)!.evidence!,
    /10.00% for 3 other posts .*3.00% for 3 with different/,
  );
  for (const override of [
    { reach: 99 },
    { sourceConnection: "another" },
    { platform: "TikTok" },
    { format: "Story" },
    { published: new Date(now) },
    { title: "Instagram post 123" },
  ]) {
    assert.equal(
      openingAnalysis(
        post,
        [post, ...rows.slice(1), { ...rows[0], ...override }],
        now,
      )?.evidence,
      null,
    );
  }
});
test("Opening feedback avoids invented patterns when labels or evidence are missing", () => {
  assert.equal(
    openingAnalysis({ ...post, title: "Instagram post 123" }, [], now),
    null,
  );
  assert.equal(
    openingAnalysis({ ...post, title: "How to build a workshop" }, [], now)
      ?.title,
    "How-to",
  );
  assert.equal(
    openingAnalysis({ ...post, title: "Did this work?" }, [], now)?.title,
    "Question",
  );
  assert.equal(openingAnalysis(post, [], now)?.evidence, null);
});
