import test from "node:test";
import assert from "node:assert/strict";
import {
  arrange,
  initial,
  shortlist,
  clipNotes,
  recover,
  day,
  adaptationSettings,
} from "../lib/campaign-plan";
import { campaignPack, packFiles } from "../lib/campaign-pack";
import { forecast } from "../lib/agency";
import { objectionMatches } from "../lib/client-insights";
import { openDates } from "../lib/calendar-review";
const original = [
  {
    start: 0,
    length: 14,
    text: "The first trial failed. Why did it fail? I used a different microphone.",
  },
  {
    start: 20,
    length: 15,
    text: "What did the next take teach me? I learned to listen. Then I moved the speaker.",
  },
  {
    start: 50,
    length: 19,
    text: "This is the final setup. Record for 10 seconds. Compare both recordings.",
  },
];
const start = "2028-02-28";
const items = campaignPack(original, start);
test("rotation separates excerpts, respects cadence, and never carries approval onto changed dates", () => {
  const arranged = arrange(
    items.map((i) => ({ ...i, approved: true })),
    start,
    { ...initial, cadence: 3 },
  );
  assert.equal(arranged[0].kind, "Reel");
  assert.deepEqual(
    arranged.slice(0, 4).map((i) => i.date),
    [start, "2028-03-01", "2028-03-03", "2028-03-06"],
  );
  assert.notDeepEqual(arranged[1].source, arranged[0].source);
  assert.ok(arranged.every((i) => !i.approved));
  assert.deepEqual(
    arranged.map((i) => i.body).sort(),
    items.map((i) => i.body).sort(),
  );
  assert.equal(
    arrange(items, start, { ...initial, intent: "Brand" })[0].kind,
    "Carousel",
  );
  assert.equal(
    arrange(items, start, { ...initial, intent: "Sell" })[0].kind,
    "Post",
  );
});
test("device restore validates dates, scope-independent text and source indices and drops approval", () => {
  const saved = {
    version: 1,
    original,
    start,
    strategy: initial,
    items: [{ ...items[0], approved: true, privateToken: "discard" }],
  };
  const loaded = recover(saved);
  assert.equal(loaded.items[0].approved, false);
  assert.ok(!("privateToken" in loaded.items[0]));
  assert.throws(() =>
    recover({ ...saved, items: [{ ...items[0], source: [9] }] }),
  );
  assert.throws(() => recover({ ...saved, start: "2027-02-29" }));
  assert.throws(() =>
    recover({ ...saved, strategy: { ...initial, cadence: 0 } }),
  );
  assert.equal(day.safeParse("2028-04-31").success, false);
});
test("exports use the selected brief and omit private identifiers", () => {
  const plan = {
    ...initial,
    platform: "YouTube" as const,
    intent: "Sell" as const,
    avatarId: "private",
    offerId: "secret",
  };
  const result = packFiles([{ ...items[0], approved: true }], original, plan);
  const text = new TextDecoder().decode(result["schedule.csv"]);
  assert.match(text, /,Sell,YouTube/);
  assert.doesNotMatch(text, /secret|private/);
  assert.equal(adaptationSettings(plan).avatarId, "private");
  assert.ok(!("cadence" in adaptationSettings(plan)));
});
test("shortlist prefers complete speech to an overlapping fragment and skips missing captions", () => {
  const fragment = {
    ...original[0],
    text: "and " + original[0].text.slice(0, -1),
  };
  const picks = shortlist([
    fragment,
    ...original,
    { ...original[1], text: "" },
    original[1],
  ]);
  assert.deepEqual([...picks].sort(), [1, 2, 3]);
  assert.equal(clipNotes(fragment).length, 2);
  assert.equal(clipNotes(original[0]).length, 0);
});
test("planner spreads future suggestions and accounts for partial weeks", () => {
  const post = {
    id: "a",
    title: "a",
    intent: "Sell",
    platform: "Instagram",
    review: "approved",
  };
  const dates = openDates(
    [["2028-02-15", [post]]],
    "2028-02",
    "2028-02-13",
    29,
    2,
  );
  assert.equal(dates.length, 5);
  assert.equal(dates.at(-1), "2028-02-29");
  assert.equal(new Set(dates).size, dates.length);
  assert.ok(dates.every((d) => d > "2028-02-13" && d !== "2028-02-15"));
});
test("agency production estimate counts each open slot once", () => {
  const row = {
    gap: 6,
    scheduled: 1,
    pending: 2,
    ready: 1,
    changes: 1,
    drafts: 1,
    review: 2,
  };
  assert.deepEqual(forecast(row, { create: 60, revise: 25, review: 10 }), {
    fresh: 1,
    revisions: 1,
    drafts: 1,
    approvals: 2,
    minutes: 160,
  });
  assert.equal(
    forecast({ ...row, gap: 1 }, { create: 60, revise: 25, review: 10 })
      .minutes,
    0,
  );
});
test("handoff matches specific saved concerns against recent incoming messages only", () => {
  const question = {
    state: "inbound",
    body: "Can the evening class accommodate beginners?",
    sent: new Date(),
  };
  const people = [
    {
      name: "New client",
      answers: {
        objections: [
          { concern: "Is the evening class for new students?", answer: "Yes." },
        ],
      },
    },
  ];
  assert.equal(objectionMatches([question], people)[0].score, 2);
  assert.deepEqual(
    objectionMatches([{ ...question, state: "sent" }], people),
    [],
  );
  assert.deepEqual(
    objectionMatches([{ ...question, body: "evening evening" }], people),
    [],
  );
});
