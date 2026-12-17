import { test } from "node:test";
import assert from "node:assert/strict";
import { spokenInserts, storyOptions } from "../lib/reel-stories";
import { cutCheck, readableInk, sceneReview } from "../lib/cut-check";
import { compareDelivery } from "../lib/agency";
import { topicSignal, similarTopic } from "../lib/topic-signals";
import { directorPlan } from "../lib/director-plan";
import { starterIdeas } from "../lib/post-ideas";

test("Audio, caption and transition checks point to edited seconds", () => {
  const sound = new Float32Array(4000);
  sound[2400] = 1;
  const words = Array.from({ length: 8 }, (_, i) => ({
    start: 2 + i * 0.24,
    end: 2.14 + i * 0.24,
    word: "Fast",
  }));
  const result = cutCheck(sound, 1000, words, [
    { at: 0, until: 1, start: 0, length: 1, source: 0 },
    { at: 1, until: 2, start: 1, length: 1, source: 0 },
    { at: 2, until: 2.12, start: 0, length: 0.12, source: 1 },
    { at: 2.12, until: 4, start: 3, length: 1.88, source: 0 },
  ]);
  assert.equal(result.cuts, 2);
  assert.equal(result.peak, 0);
  assert.equal(
    result.issues.find((i) => i.message.includes("ceiling"))?.at,
    2.4,
  );
  assert.equal(result.issues.find((i) => i.message.includes("Eight"))?.at, 2);
  assert.equal(
    result.issues.find((i) => i.message.includes("short shot"))?.at,
    2,
  );
  const review = sceneReview(result);
  review(0, 0, 0, 0, 0);
  review(0.3, 0.3, 50, 5, 60);
  review(0.7, 0.7, 121, 32, 0);
  review(1.5, 1.5, 0, 0, 0);
  review(2.3, 0.1, 0, 0, 0);
  assert.equal(result.cover, 0.7);
  assert.equal(result.issues.find((i) => i.message.includes("black"))?.at, 1.5);
  assert.equal(readableInk("#ffffff", "#ffffef"), "#000000");
  assert.equal(readableInk("#000000", "#111111"), "#ffffff");
  assert.equal(readableInk("#101010", "#fafafa"), "#fafafa");
});

test("Cutaways follow the spoken detail without changing narration or reusing inserts", () => {
  const sources = ["intro.mp4", "Coffee-grinder.MOV", "table.mp4"].map(
    (name, id) => ({
      name,
      duration: id === 0 ? 15 : 3,
      url: "",
      samples: [{ time: 2, image: "", quality: 40 }],
    }),
  );
  const shots = [{ beat: 0, source: 0, start: 0, length: 15 }];
  const words = [
    { start: 0.1, end: 0.3, word: "table" },
    { start: 3, end: 3.3, word: "Coffee," },
    { start: 5, end: 5.2, word: "table" },
    { start: 9, end: 9.4, word: "coffee" },
  ];
  const seq = spokenInserts(sources, shots, words)!;
  assert.deepEqual(
    seq.map((s) => s.source),
    [0, 1, 0],
  );
  assert.ok(Math.abs(seq[0].length - 2.82) < 0.001);
  assert.equal(
    seq.reduce((a, s) => a + s.length, 0),
    15,
  );
  assert.ok(
    seq.every(
      (s) =>
        s.start >= 0 &&
        s.start + s.length <= sources[s.source].duration + 0.001,
    ),
  );
  assert.equal(spokenInserts(sources, shots, []), undefined);
  assert.equal(spokenInserts(sources, seq, words), undefined);
});
test("Suggested passages have distinct bounds and keep a question with its reply", () => {
  const words =
    "Why did I stop recording outside? Cars kept drowning out every word. A quiet room changed the entire recording. Try standing next to a heavy curtain. My last take was the one I used. Here are the final settings I kept."
      .split(" ")
      .map((word, i) => ({ word, start: i * 0.8, end: i * 0.8 + 0.65 }));
  const options = storyOptions(words, 39);
  assert.equal(options.length, 3);
  for (const story of options) {
    const selected = words.filter(
      (w) => w.start >= story.from && w.end <= story.to,
    );
    assert.ok(selected.at(-1)?.word.endsWith("."));
    assert.ok(!selected[0].word.startsWith("Cars"));
    if (story.name === "Question & answer")
      assert.equal(selected[0].word, "Why");
  }
  assert.deepEqual(storyOptions([], 39), []);
});

test("A topic needs independent comparable data and resists one viral outlier", () => {
  const now = new Date("2026-03-22T12:00Z");
  const title = "Better phone lighting indoors";
  const idea = {
    ...starterIdeas[0],
    platform: "Instagram" as const,
    title,
    origin: "Idea Bank",
    intent: "Grow" as const,
  };
  const posts = Array.from({ length: 8 }, (_, i) => ({
    title: i < 3 ? title + " " + i : "Fresh ideas " + i,
    platform: "Instagram",
    published: new Date(+now - (i + 2) * 86400000),
    saves: i < 3 ? 9 : 2,
    shares: 2,
    likes: 10,
    reach: 100,
    comments: 2,
    format: "Reel",
    id: String(i),
    intent: "Grow",
  }));
  assert.ok(similarTopic(title, "Better phone lighting indoors!"));
  assert.equal(topicSignal(posts, idea, "Saves", now).evidence?.typical, 9);
  assert.equal(topicSignal(posts.slice(1), idea, "Saves", now).weight, 0);
  assert.equal(
    topicSignal(
      posts.map((p, i) => ({ ...p, saves: i === 1 ? 70 : 2 })),
      idea,
      "Saves",
      now,
    ).weight,
    0,
  );
  assert.equal(
    topicSignal(
      posts.map((p, i) => ({ ...p, format: i < 3 ? "Carousel" : "Reel" })),
      idea,
      "Saves",
      now,
    ).weight,
    0,
  );
  const plan = directorPlan({
    now,
    zone: "UTC",
    ideas: [idea, { ...idea, title: "Record dialogue without echoes" }],
    posts,
    decisions: [],
    activity: [],
    goal: "Saves",
    canSell: false,
  });
  assert.equal(plan.days[0].title, "Record dialogue without echoes");
  assert.match(plan.days[1].pick!.topicNote!, /3 times/);
});
test("An approval due today takes precedence over a larger backlog", () => {
  const load = {
    drafts: 1,
    review: 1,
    ready: 0,
    scheduled: 0,
    pending: 1,
    changes: 0,
  };
  const due = {
    at: "2030-03-20T12:00Z",
    id: "a",
    title: "First",
    stage: "review" as const,
  };
  assert.ok(
    compareDelivery(
      { ...load, deadline: due },
      { ...load, pending: 4, deadline: { ...due, at: "2030-03-22T11:21Z" } },
    ) < 0,
  );
});
import { learnedEdits, styleHistory } from "../lib/reel-style";
import { defaults } from "../lib/edit";
test("Style learning uses a local consensus, ignores outliers and strips private data", () => {
  const example = {
    ...defaults,
    editorial: true,
    words: ["secret"],
    name: "customer.mp4",
    music: "private",
  };
  const rows = styleHistory.parse([
    example,
    example,
    example,
    { ...example, speed: 1.15 },
  ]);
  assert.ok(
    !JSON.stringify(rows).includes("secret") &&
      !JSON.stringify(rows).includes("customer") &&
      !JSON.stringify(rows).includes("private"),
  );
  assert.deepEqual(learnedEdits(rows.slice(0, 2)).change, {});
  assert.equal(learnedEdits(rows).change.editorial, true);
  assert.equal(learnedEdits(rows).change.speed, undefined);
  assert.equal(learnedEdits(rows.slice(0, 3)).change.speed, 1);
});

import { sceneAccents } from "../lib/reel-audio";
test("Optional scene sounds only touch quiet transitions between separate takes", () => {
  const rate = 48000;
  const clips = [0, 1, 2, 3, 3].map((source, i) => ({
    source,
    at: i * 3,
    until: i * 3 + 3,
  }));
  const sound = new Float32Array(rate * 15);
  sound[0] = 0.25;
  sceneAccents(sound, clips, [{ start: 8.9, end: 9.1 }], rate);
  assert.equal(sound[0], 0.25);
  assert.ok(
    sound.subarray(rate * 2, rate * 4).some((v) => Math.abs(v) > 0.001),
  );
  assert.ok(!sound.subarray(rate * 4).some(Boolean));
  const silent = new Float32Array(sound.length);
  sceneAccents(silent, clips, [], rate);
  assert.ok(!silent.some(Boolean));
});
