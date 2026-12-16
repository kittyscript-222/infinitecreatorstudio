import test from "node:test";
import assert from "node:assert/strict";
import {
  pattern,
  shortlist,
  reviewOpening,
  writingTest,
} from "../lib/editorial-lab";
import { arc } from "../lib/spoken-evidence";
import { campaignPack } from "../lib/campaign-pack";
const now = new Date("2026-12-01T00:00:00Z");
const posts = Array.from({ length: 8 }, (_, i) => ({
  id: String(i),
  title:
    i < 4
      ? "Where should I place the light?"
      : "Move the light closer to the wall.",
  published: new Date(+now - 2 * 86400000),
  platform: "Instagram",
  format: "Reel",
  reach: 1000,
  saves: i < 4 ? 50 : 5,
  shares: i < 4 ? 1 : 50,
  likes: 1,
  comments: 1,
}));
test("writing tests respect goal, cohort and privacy and reject isolated spikes", () => {
  assert.deepEqual(writingTest(posts, "Instagram", "reel", "Saves", now), {
    goal: "Saves",
    opening: "try question",
  });
  assert.equal(
    pattern(posts, "Instagram", "Reel", "Shares", now)?.include,
    false,
  );
  assert.equal(
    pattern(posts, "Instagram", "Carousel", "Shares", now),
    undefined,
  );
  assert.equal(pattern(posts, "TikTok", "Reel", "Shares", now), undefined);
  for (const change of [
    { reach: 99 },
    { published: now },
    { published: new Date(0) },
  ])
    assert.equal(
      pattern(
        [{ ...posts[0], ...change }, ...posts.slice(1)],
        "Instagram",
        "Reel",
        "Shares",
        now,
      ),
      undefined,
    );
  assert.equal(
    pattern(
      posts.map((p, i) => ({ ...p, saves: i === 1 ? 950 : 1 })),
      "Instagram",
      "Reel",
      "Saves",
      now,
    ),
    undefined,
  );
});
test("source briefs keep below-median booked posts, flag repeats and align watchlist by topic and network", () => {
  const rows = shortlist(
    [...posts, { ...posts[0], id: "new", published: now }],
    "Saves",
    now,
    { "6": { leads: 3, bookings: 2, external: 0 } },
    [
      {
        network: "Instagram",
        title: "Place your light here",
        views: 300,
        baseline: 100,
        url: "",
        creator: "camera",
      },
    ],
  );
  assert.equal(rows.length, 5);
  assert.equal(rows.find((p) => p.id === "6")?.outcome?.bookings, 2);
  const first = rows.find((p) => p.id === "0");
  assert.equal(first?.repeated, true);
  assert.equal(first?.reference?.lift, 3);
  assert.equal(first?.count, 7);
});
test("hook checks identify repeated and excluded language and reward exact customer language", () => {
  const result = reviewOpening(
    "Unlock the morning light",
    ["Unlock the morning light!"],
    "morning light",
    "unlock",
  );
  assert.equal(result?.flags.length, 3);
  assert.equal(
    reviewOpening("Look at the morning light", [], "morning light", "")?.notes
      .length,
    1,
  );
});
test("spoken adaptations use actual question and answer, omit filler and retain source timing", () => {
  const text =
    "Welcome back everyone. Where did the shadow go? I moved the light 3 feet.";
  const pack = campaignPack([{ text, start: 30, length: 15 }], "2026-12-01");
  assert.equal(pack.find((p) => p.kind === "Reel")?.body, text);
  assert.equal(
    pack.find((p) => p.kind === "Story")?.body,
    "Where did the shadow go?\n\nI moved the light 3 feet.",
  );
  assert.equal(
    pack.find((p) => p.kind === "Post")?.body,
    "Where did the shadow go?\n\nI moved the light 3 feet.",
  );
  assert.ok(
    arc("How did I do it?", "I moved the light 3 feet.", 32, 16).score >
      arc("Welcome back", "What happened?", 80, 16).score,
  );
});
import { campaignCards, matchAngles } from "../lib/director";
test("monthly angles follow the excerpt without duplicating slots or changing dates", () => {
  const source = [
    "We were still setting up.",
    "It cost $60 to replace the lens.",
    "My mistake was filming in the dark.",
  ];
  const dates = ["2026-01-01", "2026-01-04", "2026-01-08"];
  const plan = campaignCards(
    dates,
    "Night photography",
    source.join("\n"),
    "Instagram",
    false,
  );
  assert.deepEqual(
    plan.map((c) => c.angle),
    [0, 9, 4],
  );
  assert.deepEqual(
    plan.map((c) => c.date),
    dates,
  );
  assert.ok(plan.every((card, i) => card.brief.endsWith(source[i])));
  assert.equal(new Set(matchAngles(Array(30).fill(source[1]))).size, 30);
});
test("orders keep a low engagement source eligible without moving revenue across posts", () => {
  const rows = shortlist(
    posts,
    "Saves",
    now,
    null,
    [],
    [{ id: "6", amount: 1200, currency: "USD", count: 1 }],
  );
  assert.equal(rows.find((p) => p.id === "6")?.orders[0]?.amount, 1200);
  assert.equal(rows.find((p) => p.id === "0")?.orders.length, 0);
});
import { observedOpening, sourceLine } from "../lib/editorial-lab";
import { voicePatterns } from "../lib/voice-patterns";
test("matched openings require exact normalized words in the same cohort", () => {
  assert.deepEqual(
    observedOpening(
      posts,
      "where should I place the light",
      "Instagram",
      "Reel",
      "Saves",
      now,
    ),
    { count: 4, median: 5 },
  );
  assert.equal(
    observedOpening(
      posts,
      "place the light",
      "Instagram",
      "Reel",
      "Saves",
      now,
    ),
    undefined,
  );
  assert.equal(
    sourceLine(
      "I had a bad day. I moved the lamp closer.",
      "How to move the lamp",
    ),
    "I moved the lamp closer.",
  );
});
test("repeated edits learn what the author consistently cuts", () => {
  const pairs = [1, 2, 3].map((i) => ({
    id: String(i),
    before: "Hey everyone, unlock better shadows!",
    after: "Move the lamp left.",
  }));
  const rules = voicePatterns(pairs);
  assert.ok(rules.some((r) => r.note.includes("inflated")));
  assert.ok(rules.some((r) => r.note.includes("greeting")));
  assert.ok(!JSON.stringify(rules).includes("lamp"));
});
