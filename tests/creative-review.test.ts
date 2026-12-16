import test from "node:test";
import assert from "node:assert/strict";
import { comparisons, overlaps } from "../lib/creative-review";
import { preferences } from "../lib/radar-order";
import { reference, finishes } from "../lib/style-lab";
import { voicePatterns } from "../lib/voice-patterns";
import { brain, guidance } from "../lib/intelligence";
import { reelStyle } from "../lib/reel-style";
import { defaults } from "../lib/edit";

test("sampled light and change frequency only suggest bounded editing controls", () => {
  const a = new Uint8Array([35, 45]),
    b = new Uint8Array([210, 220]);
  assert.throws(() => reference([a, b]));
  assert.throws(() => reference([a, a, new Uint8Array(1)]));
  assert.equal(reference([a, a, a]).settings.grade, "cinematic");
  assert.equal(reference([b, b, b]).settings.preservePauses, true);
  assert.equal(reference([a, b, a]).changes, 2);
  assert.equal(reference([a, b, a]).settings.speed, 1.05);
  assert.equal(finishes.length, 8);
  for (const f of finishes)
    assert.equal(
      reelStyle.parse({ ...defaults, ...f.settings }).grade,
      f.settings.grade,
    );
});
test("repeated passages are flagged despite punctuation, never on short greetings", () => {
  const t = "The best time to visit the coast is in spring";
  assert.deepEqual(
    overlaps([
      t,
      "Welcome back",
      "Welcome back",
      t.toUpperCase() + ", before the crowds.",
    ]),
    [{ first: 0, second: 3, percent: 100 }],
  );
});
test("title comparisons require separate viable cohorts with comparable formats and reach", () => {
  const now = new Date("2026-05-01T00:00:00Z");
  const posts = [1, 2, 96, 5, 6, 7].map((saves, i) => ({
    id: String(i),
    title: i < 3 ? "Why?" : "Try it",
    reach: 100,
    platform: "Instagram",
    format: "Reel",
    published: new Date(+now - 86400000),
    likes: 0,
    saves,
    shares: 1,
    comments: 0,
  }));
  const [a] = comparisons(posts, "Saves", now);
  assert.equal(a.a, 2);
  assert.equal(a.b, 6);
  assert.equal(a.id, "5");
  for (const change of [
    { format: "Carousel" },
    { platform: "TikTok" },
    { reach: 99 },
    { published: now },
  ]) {
    assert.equal(
      comparisons(
        [{ ...posts[0], ...change }, ...posts.slice(1)],
        "Engagement",
        now,
      ).length,
      0,
    );
  }
});
test("learning requires distinct edited drafts and never sends preference history", () => {
  const rows = ["a", "b", "c"].map((id) => ({
    id,
    before: "A new discovery",
    after: "What changed?",
  }));
  assert.deepEqual(voicePatterns([rows[0], rows[0], rows[1]]), []);
  assert.equal(voicePatterns(rows)[0].count, 3);
  const memory = brain.parse({
    goal: "Saves",
    audience: "",
    stories: "",
    language: "",
    objections: "",
    beliefs: "",
    avoid: "",
    useAI: false,
    previous: ["retired"],
    styleNotes: "current",
  });
  assert.equal(guidance(memory), undefined);
  assert.equal(guidance({ ...memory, useAI: true })?.styleNotes, "current");
  assert.ok(
    !JSON.stringify(guidance({ ...memory, useAI: true })).includes("retired"),
  );
});
test("radar matches saves once per topic and respects dismissal", () => {
  const cards = ["Writing tips", "Writing practice", "Other"].map(
    (title, i) => ({
      id: String(i),
      title,
      intent: "Grow",
      platform: "Instagram",
    }),
  );
  const scores = preferences(cards, new Set(["0:0", "0:1"]), []);
  assert.equal(scores.get("0")?.score, 0);
  assert.equal(scores.get("1")?.score, 7);
  assert.equal(preferences(cards, new Set(["0:0"]), ["0"]).get("1")?.score, -7);
});

import { distance } from "../lib/visual-match";
test("similar images retain the spatial arrangement of colours", () => {
  const a = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]);
  const b = new Uint8ClampedArray([0, 0, 255, 255, 255, 0, 0, 255]);
  assert.equal(distance(a, a), 0);
  assert.ok(distance(a, b) > 100);
  assert.throws(() => distance(a, b.slice(0, 4)));
  for (const f of finishes)
    assert.notEqual(f.settings.silence, f.settings.preservePauses);
});
import {
  clientWork,
  leadAttention,
  postCohort,
} from "../lib/operations-review";
test("attention queue excludes practice, blocked and stale leads, keeps human requests", () => {
  const now = new Date("2026-04-01T10:00Z");
  const a = {
    stage: "Qualified",
    blocked: false,
    paused: false,
    connection: "live",
    lastInbound: now,
  };
  const old = { ...a, lastInbound: new Date(+now - 86400000) };
  const handoff = { ...old, stage: "Handoff", paused: true };
  assert.deepEqual(
    leadAttention(
      [
        a,
        old,
        handoff,
        { ...handoff, blocked: true },
        { ...a, connection: "practice" },
      ],
      now,
    ).map((v) => v.row),
    [handoff, a],
  );
  assert.deepEqual(
    clientWork([
      { pending: 2, changes: 1, gap: 2 },
      { pending: 1, changes: 1, gap: 0 },
    ]),
    [["Unassigned", { pending: 3, clients: 2, changes: 2, slots: 2 }]],
  );
});
test("post cohorts never combine currencies or count unrelated outcomes", () => {
  const post = {
    id: "p",
    platform: "Instagram",
    title: "Post",
    format: "Reel",
    published: new Date("2026-03-01"),
    likes: 0,
    comments: 0,
    saves: 0,
    shares: 0,
    reach: 0,
  };
  const payments = ["USD", "EUR"].map((currency) => ({
    currency,
    post,
    count: 1,
    amount: 100,
  }));
  const data = { leads: 1, bookings: 1, external: 20.5 };
  const report = postCohort(
    [post],
    "2026-03",
    { p: data, other: data },
    payments,
  );
  assert.equal(report.external, 2050);
  assert.equal(report.leads, 1);
  assert.deepEqual(report.amounts, [
    ["USD", 100],
    ["EUR", 100],
  ]);
  assert.equal(
    postCohort([post], "2026-04", { p: data }, payments).amounts.length,
    0,
  );
});
