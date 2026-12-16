import test from "node:test";
import assert from "node:assert/strict";
import { campaignPack, packFiles } from "../lib/campaign-pack";
import { quietRoom } from "../lib/reel-audio";
import { instructions } from "../lib/edit";
import { relatedTerms } from "../lib/idea-search";
import { calendarReview } from "../lib/calendar-review";
import { preferences } from "../lib/radar-order";
import { slideLayout } from "../lib/ai/model";
import { layoutAt } from "../lib/draft-edits";

test("campaign packs preserve chronology in decks, skip duplicate takes and export approved copy only", () => {
  const clips = [
    {
      start: 65,
      length: 20,
      text: "I built a second garden. What made the difference? I planted after the frost.",
    },
    {
      start: 0,
      length: 24,
      text: "I lost the first seedlings. Then I moved the pots indoors. It worked.",
    },
  ];
  const items = campaignPack(
    [...clips, ...clips, { start: 9, length: 1, text: "" }],
    "2028-02-28",
  );
  assert.equal(items.filter((i) => i.kind === "Reel").length, 2);
  assert.equal(items[1].date, "2028-02-29");
  assert.equal(items[2].date, "2028-03-01");
  const deck = items.find((i) => i.kind === "Carousel")!;
  assert.deepEqual(deck.source, [1, 0]);
  assert.ok(deck.body.indexOf("lost") < deck.body.indexOf("built"));
  assert.deepEqual(packFiles(items, clips), {});
  deck.approved = true;
  const files = packFiles(items, clips);
  assert.equal(Object.keys(files).length, 2);
  const csv = new TextDecoder().decode(files["schedule.csv"]);
  assert.match(csv, /00:00:00–00:00:24 \/ 00:01:05–00:01:25/);
  assert.doesNotMatch(csv, /garden/);
  deck.date = "=unsafe";
  assert.deepEqual(packFiles(items, clips), {});
});
test("room reduction preserves speech onsets, steady quiet speech and sample count", () => {
  const samples = new Float32Array(48000).fill(0.004);
  samples.fill(0.2, 20000, 37000);
  quietRoom(samples, 48000);
  assert.ok(samples[15000] < 0.002);
  assert.ok(samples[20000] > 0.199);
  assert.equal(samples.length, 48000);
  const voice = new Float32Array(48000).fill(0.02);
  const copy = voice.slice();
  quietRoom(voice, 48000);
  assert.deepEqual(voice, copy);
  const edit = instructions(
    "Make this a slower documentary, reduce background noise and keep my natural pauses",
  );
  assert.equal(edit.silence, false);
  assert.equal(edit.speed, 0.95);
  assert.equal(edit.roomReduction, true);
  assert.equal(instructions("no noise reduction").roomReduction, false);
});
test("calendar gaps prorate the last period and repeated openings stay platform-specific", () => {
  const post = {
    title: "How I learned to tell a story",
    id: "id",
    platform: "Instagram",
    intent: "Brand",
    review: "approved",
  };
  const result = calendarReview(
    [
      [
        "2026-01-02",
        [
          post,
          { ...post, id: "b" },
          { ...post, id: "c", platform: "TikTok", review: "draft" },
        ],
      ],
    ],
    31,
    3,
  );
  assert.equal(result.weeks[0].count, 3);
  assert.equal(result.weeks[4].target, 2);
  assert.equal(result.review, 1);
  assert.equal(result.repeats.length, 1);
  assert.equal(result.mix.get("Brand"), 3);
});
test("related searches and profile matches show the contributing topic", () => {
  const groups = relatedTerms("ideas about overcoming price objections");
  assert.equal(groups.length, 2);
  assert.ok(groups[0].includes("budget"));
  const row = {
    id: "a",
    platform: "Instagram",
    title: "Pricing my first workshop",
    intent: "Sell",
  };
  const score = preferences([row], new Set(), [], {
    winners: ["My pricing checklist"],
    pillars: ["Workshop"],
    offerNames: [],
  }).get("a")!;
  assert.equal(score.score, 7);
  assert.equal(score.fit.length, 2);
  assert.equal(score.reason, "");
});
test("photo positioning validates bounds and follows the selected slide", () => {
  const layout = slideLayout.parse({
    position: "top",
    alignment: "inherit",
    scale: 100,
    shade: 67,
    focusX: 0,
    focusY: 90,
  });
  assert.equal(slideLayout.safeParse({ ...layout, focusX: -1 }).success, false);
  const d = {
    style: {
      fonts: "Sans" as const,
      palette: [],
      alignment: "center" as const,
      size: 72,
      layouts: [layout],
    },
    lines: ["first", "next"],
  };
  assert.equal(layoutAt(d, 0).focusY, 90);
  assert.equal(layoutAt(d, 1).focusY, undefined);
});

import { handoff, engagementChange } from "../lib/client-insights";
test("handoff counts incoming questions without copying conversation text", () => {
  const sent = new Date("2026-02-20T21:45:00Z");
  assert.deepEqual(
    handoff([
      { state: "inbound", sent, body: "How much? Price?" },
      { state: "sent", sent, body: "When?" },
      { state: "inbound", sent: new Date(0), body: "Is it for me?" },
    ]),
    {
      latest: "2026-02-20 21:45",
      questions: 2,
      themes: ["Price × 1", "Fit × 1"],
    },
  );
  assert.equal(handoff([]).latest, undefined);
});
test("report uses percentage points and declines sparse comparisons", () => {
  assert.match(
    engagementChange({ average: 3, count: 3 }, { average: 4.2, count: 5 }),
    /-1.2 percentage points/,
  );
  assert.match(
    engagementChange({ average: 3, count: 2 }, { average: 4.2, count: 5 }),
    /at least three/,
  );
});
