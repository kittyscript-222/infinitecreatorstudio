import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  creativeBrief,
  editSignature,
  suggestToday,
} from "../lib/creative-brief";
import { fromBrand } from "../lib/customers";
import { sameOpening, unsupportedExperience } from "../lib/editorial-standards";
import { clipBrief, highlightSet } from "../lib/clip-director";
import { journeyCards, campaignDates } from "../lib/director";
import { cardSchema } from "../lib/week";
import { breakouts } from "../lib/trend-signals";
import { tightenSlides } from "../lib/carousel-direction";
import { localRetakes } from "../lib/local-retakes";
import { signatureSettings, reference } from "../lib/style-lab";
import { forecastLog, reconcileForecasts } from "../lib/forecast-log";

test("the brief uses the buyer's own question and keeps it out of growth posts", () => {
  const reader = {
    ...fromBrand(),
    problem: "Dim lighting",
    language: "My room looks dark",
    objections: [
      { concern: "Does it work outdoors?", answer: "Check exposure." },
    ],
  };
  assert.equal(
    creativeBrief("outdoors", "Reel", "Sell", reader, "Photo day").tension,
    reader.objections[0].concern,
  );
  assert.equal(
    creativeBrief("outdoors", "Carousel", "Grow", reader).objection,
    undefined,
  );
  assert.ok(
    suggestToday("Photo day", reader, []).some(
      (c) => c.title === "Dim lighting",
    ),
  );
});
test("edit preferences depend on consistent changes to the same format", () => {
  const changes = Array.from({ length: 3 }, () => ({
    id: randomUUID(),
    kind: "reel",
    original: ["The plan"],
    revised: ["The plan?"],
    captionBefore: "",
    captionAfter: "",
  }));
  assert.equal(editSignature(changes, "carousel").length, 0);
  assert.equal(editSignature(Array(4).fill(changes[0]), "reel").length, 0);
  assert.equal(editSignature(changes, "reel")[0].count, 3);
  assert.equal(editSignature(changes.slice(1), "reel").length, 0);
});
test("opening reuse ignores punctuation and unsupported first person claims need source evidence", () => {
  assert.ok(sameOpening("Where did it go?", "WHERE did it go"));
  assert.ok(unsupportedExperience(["I sold out in three days."], "example"));
  assert.equal(
    unsupportedExperience(["I sold out."], "Yesterday I sold out"),
    false,
  );
});
test("clip sets avoid duplicates, fragments and mismatched goals", () => {
  const segments = [
    "Start by opening a window and checking the light on your face.",
    "What if the project is too expensive for your team? Try a small sample.",
    "And then there was a long gap between the cars.",
    "Start by opening a window and checking the light on your face.",
  ].map((text, i) => ({ text, start: i * 20, length: 17 }));
  assert.equal(clipBrief(segments[1].text).category, "Objection");
  assert.equal(highlightSet(segments, "Sell").length, 1);
  assert.equal(highlightSet(segments, "Mix").length, 2);
});
test("the earlier full take survives a stall in the second", () => {
  const words = "Go left now. Go left now.".split(" ").map((word, i) => {
    const start = i * 0.4 + Number(i >= 4);
    return { word, start, end: start + 0.25 };
  });
  assert.equal(localRetakes(words)[0].first, 3);
});
test("caption overrides require stable evidence", () => {
  const sample = {
    ...reference([1, 2, 3].map((n) => new Uint8Array([n]))),
    opening: 0,
    seconds: 9,
    zone: "lower" as const,
    signature: { typeChanges: 3, ramps: 0, zooms: 0, secondsPerShot: 3 },
  };
  assert.deepEqual(
    signatureSettings([sample, { ...sample, zone: "middle" }]),
    {},
  );
  assert.deepEqual(signatureSettings([sample]), {
    captionZone: "lower",
    highlight: true,
  });
});
test("trimming respects the budget, caveats, quotes, locked lines and both ends", () => {
  const line = "To be honest, light matters.";
  const lines = [
    line,
    line,
    line,
    "To be honest, 12 minutes.",
    "To be honest, unless it rains.",
    "“To be honest, light matters.”",
    line,
  ];
  const result = tightenSlides(lines, [2], 30);
  assert.equal(result.removed, 3);
  assert.equal(result.lines[1], "Light matters.");
  assert.deepEqual(result.lines.slice(2), lines.slice(2));
  assert.equal(tightenSlides(lines, [], 1).removed, 0);
});
const now = new Date("2026-06-30");
const history = Array.from({ length: 7 }, (_, i) => ({
  id: randomUUID(),
  title: "Window",
  published: new Date(+now - (i + 2) * 86400000),
  platform: "Instagram",
  format: "Reel",
  reach: i ? 100 : 300,
  likes: 5,
  saves: 1,
  shares: 1,
  comments: 1,
  sourceConnection: "first",
}));
test("breakouts use older posts for the same connected account only", () => {
  assert.equal(breakouts(history, +now)[0].lift, 3);
  assert.equal(
    breakouts(
      history.map((p, i) => (i > 4 ? { ...p, sourceConnection: "other" } : p)),
      +now,
    ).length,
    0,
  );
});
test("journeys skip existing dates and link objections to an actual offer", () => {
  const dates = campaignDates("2026-07-01", 7, ["2026-07-02"]).slice(0, 7);
  const cards = journeyCards(
    dates,
    "Lighting",
    "Try the window.",
    "Instagram",
    "Coaching",
    history,
    now,
  );
  cards.forEach((c) => cardSchema.parse(c));
  assert.equal(cards[1].date, "2026-07-03");
  assert.equal(cards[5].intent, "Sell");
  assert.match(cards[6].brief, /Coaching/);
  assert.ok(
    journeyCards(dates, "Lighting", "", "Instagram", undefined, [], now).every(
      (c) => c.intent !== "Sell",
    ),
  );
});
test("forecast corrections need unique later matches and lower error on held-out posts", () => {
  const rates = { Engagement: 12, Saves: 3, Shares: 2, Comments: 1 };
  const log = forecastLog.parse(
    Array.from({ length: 8 }, (_, i) => ({
      piece: randomUUID(),
      at: now.toISOString(),
      opening: String(i).repeat(64),
      network: "Instagram",
      format: "Reel",
      window: "late",
      rates,
      reach: 100,
    })),
  );
  const rows = log.map((p, i) => ({
    opening: p.opening,
    published: +now + 1000 * (i + 1),
    rates,
    reach: 150,
  }));
  assert.equal(reconcileForecasts(log, rows).comparisons.reach.offset, 50);
  assert.equal(reconcileForecasts(log, [...rows, rows[1]]).count, 7);
  assert.equal(
    reconcileForecasts(
      log,
      rows.map((r) => ({ ...r, published: +now })),
    ).count,
    0,
  );
  assert.equal(
    reconcileForecasts(
      log,
      rows.map((r, i) => (i >= 4 ? { ...r, reach: 100 } : r)),
    ).comparisons.reach.offset,
    0,
  );
});
