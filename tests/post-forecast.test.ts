import test from "node:test";
import assert from "node:assert/strict";
import {
  copyChecks,
  forecast,
  readerFit,
  type Observation,
} from "../lib/post-forecast";
import { fromBrand } from "../lib/customers";
const now = new Date("2026-01-01T12:00:00Z");
const day = 86400000;
const good = "I moved the lamp three feet";
const weak = "Selecting an outdoor backdrop";
function rows(n = 60): Observation[] {
  return Array.from({ length: n }, (_, i) => {
    const published = new Date(+now - (n - i) * 3 * day);
    return {
      id: String(i),
      published,
      updatedAt: new Date(+published + 2 * day),
      title: i % 2 ? good : weak,
      reach: 1000,
      likes: 20,
      comments: 3,
      saves: i % 2 ? 80 : 5,
      shares: i % 2 ? 5 : 80,
      history: [],
    };
  });
}
test("a consistent title signal must beat its own baseline and changes direction by goal", () => {
  const sample = rows();
  const saves = forecast(sample, [weak, good, good], "Saves", now).report!;
  assert.equal(saves.test?.passed, true);
  assert.equal(saves.leader, 1);
  assert.equal(saves.candidates.length, 2);
  assert.ok(saves.candidates[1].value < 80);
  assert.equal(forecast(sample, [weak, good], "Shares", now).report?.leader, 0);
  const flat = forecast(sample, [weak, good], "Engagement", now).report!;
  assert.equal(flat.test?.passed, false);
  assert.equal(flat.leader, null);
  assert.equal(flat.base, 108);
  assert.ok(flat.candidates.every((c) => c.value === 108 && !c.supported));
});
test("late imports cannot enter historical predictions and a new topic needs its own evidence", () => {
  const sample = rows();
  const late = sample.map((p) => ({ ...p, updatedAt: now }));
  const result = forecast(late, [good, weak], "Saves", now);
  assert.equal(result.week, false);
  assert.equal(result.report?.test, undefined);
  assert.equal(result.report?.leader, null);
  const unrelated = forecast(
    sample,
    ["Driving across town today"],
    "Saves",
    now,
  );
  assert.equal(unrelated.report?.candidates[0].supported, false);
});
test("first mature measurements win over revised totals and future snapshots", () => {
  const sample = rows(9).map((p) => ({
    ...p,
    saves: 500,
    updatedAt: new Date(+now + day),
    history: [
      { ...p, saves: 9, at: new Date(+p.published + 2 * day).toISOString() },
      { ...p, saves: 99, at: new Date(+p.published + 1000).toISOString() },
    ],
  }));
  const result = forecast(sample, [good], "Saves", now);
  assert.equal(result.report?.base, 9);
  assert.equal(result.count, 9);
});
test("sparse data, low reach, future posts and duplicates cannot unlock estimates", () => {
  const sample = rows(7);
  const result = forecast(
    [
      ...sample,
      ...sample,
      { ...sample[0], id: "low", reach: 99 },
      { ...sample[0], id: "new", published: now },
    ],
    [good],
    "Saves",
    now,
  );
  assert.equal(result.report, null);
  assert.equal(result.count, 7);
});
test("reader cues stay independent from rates and surface unsupported claims and objections", () => {
  const reader = {
    ...fromBrand(),
    problem: "Losing sleep tonight",
    language: "wide awake",
    avoid: "effortless",
    objections: [
      {
        concern: "Will this fit my schedule?",
        answer: "Sessions take ten minutes.",
      },
    ],
  };
  const notes = copyChecks(
    {
      intent: "Sell",
      lines: ["Wide awake at midnight", "It is guaranteed"],
      caption: "Book today",
    },
    reader,
  );
  assert.ok(notes.some((n) => n.includes("ten minutes")));
  assert.ok(notes.some((n) => n.includes("Verify")));
  const fit = readerFit(["Effortless changes", "Still wide awake"], reader, []);
  assert.equal(fit[0].index, 1);
  assert.equal(fit[1].flags.length, 1);
});
