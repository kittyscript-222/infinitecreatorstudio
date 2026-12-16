import assert from "node:assert/strict";
import { test } from "node:test";
import { comparePeriods, dailyPlan, reviewCopy } from "../lib/briefing";
import { repurpose } from "../lib/repurpose";
import { brain } from "../lib/intelligence";
import { copySchema, requestSchema } from "../lib/ai/model";
import { localDraft } from "../lib/ai/local";
import type { Profile } from "../lib/brand";
const now = new Date("2026-05-01T00:00:00Z");
function post(age: number, likes: number) {
  return {
    id: String(age),
    title: "How I planted the first seeds",
    reach: 100,
    platform: "Instagram",
    format: "Reel",
    published: new Date(+now - age * 86400000),
    likes,
    saves: 0,
    shares: 0,
    comments: 0,
  };
}
test("Briefing compares distinct mature posts on the same network across two adjacent windows", () => {
  const posts = [
    post(1, 1),
    post(2, 2),
    post(14, 90),
    post(15, 6),
    post(16, 5),
    post(28, 8),
    post(0, 90),
    post(29, 87),
    { ...post(12, 90), reach: 99 },
  ];
  assert.deepEqual(comparePeriods(posts, now), [
    { network: "Instagram", current: 2, previous: 6, count: 3, before: 3 },
  ]);
  assert.deepEqual(comparePeriods(posts.slice(1), now), []);
});
test("Daily priorities respect the time budget and put human replies before new work", () => {
  for (const minutes of [10, 30, 60]) {
    const result = dailyPlan({
      posts: [],
      now,
      goal: "Shares",
      review: 1,
      approved: 1,
      qualified: 1,
      handoff: 1,
      planned: 2,
      drafts: 1,
      minutes,
    });
    assert.ok(result.steps.length <= 3);
    assert.ok(result.steps.reduce((n, r) => r.minutes + n, 0) <= minutes);
    assert.equal(result.steps[0].href, "/agents?stage=Handoff");
  }
});
test("Copy review flags exact phrases, unsupported claims and repeated slides", () => {
  const notes = brain.parse({
    goal: "Engagement",
    language: "quiet room",
    audience: "",
    stories: "",
    beliefs: "",
    avoid: "win,instant success",
    objections: "",
    useAI: false,
  });
  const result = reviewCopy(
    ["Winter in a quiet room", "100% instant success", "100% instant success"],
    "Try this.",
    notes,
  ).join("\n");
  assert.match(result, /phrases.*instant success/);
  assert.doesNotMatch(result, /phrases.*win/);
  assert.match(result, /Repeated line/);
  assert.match(result, /Verify/);
  assert.match(result, /Reader language.*quiet room/);
});
test("All ten creative briefs are distinct and make valid local drafts", () => {
  const choices = repurpose(
    "The first seedlings germinated in May. I moved them outside after three weeks.",
  );
  assert.equal(new Set(choices.map((c) => c.brief)).size, 10);
  for (const [direction, c] of choices.entries()) {
    const request = requestSchema.parse({
      key: crypto.randomUUID(),
      ai: false,
      topic: c.brief,
      mode: c.mode,
      story: c.story,
      kind: c.kind,
      platform: "Instagram",
      intent: "Grow",
      count: 7,
      direction,
    });
    const copy = copySchema.parse(localDraft(request, {} as Profile));
    assert.ok(copy.lines[0].split(/\s+/).length <= 11);
    assert.equal(
      copy.lines.length,
      c.kind === "carousel" ? 7 : c.kind === "reel" ? 5 : 6,
    );
    assert.ok(copy.lines[1].length > 0);
  }
});
import {
  anchorLaunch,
  launchSequence,
  campaignCards,
  campaignDates,
} from "../lib/director";
import { cardSchema } from "../lib/week";
test("Launch plans preserve weekly cadence, exclude occupied days and advertise sales on launch day", () => {
  const start = "2026-03-20",
    launch = "2026-04-04";
  const dates = campaignDates(start, 3, []);
  assert.deepEqual(anchorLaunch(dates, start, launch, [launch]), []);
  assert.deepEqual(anchorLaunch(dates, start, "2026-04-19", []), []);
  const planned = anchorLaunch(dates, start, launch, []);
  assert.equal(new Set(planned).size, dates.length);
  assert.ok(planned.includes(launch));
  const cards = launchSequence(
    campaignCards(
      planned,
      "Raised garden beds",
      "The first lesson was soil preparation.",
      "Instagram",
      false,
    ),
    launch,
  );
  for (const c of cards) cardSchema.parse(c);
  assert.ok(
    cards.filter((c) => c.date < launch).every((c) => c.intent !== "Sell"),
  );
  assert.equal(cards.find((c) => c.date === launch)?.intent, "Sell");
});
