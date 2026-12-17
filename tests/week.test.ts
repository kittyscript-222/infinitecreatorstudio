import { transcriptText, voiceGuide } from "../lib/week";
import { reviewCalendar } from "../lib/week";
import { localDraft } from "../lib/ai/local";
import type { Profile } from "../lib/brand";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  attribution,
  compare,
  packageText,
  planSchema,
  planWeek,
  emptyWeek,
  type Post,
} from "../lib/week";
import { alternateCut } from "../lib/rough-cut";
import { cutDuration } from "../lib/reel-timeline";
test("week plans cross years, clip transcripts and only sell with an offer", () => {
  const cards = planWeek(
    "2026-12-30",
    "Workshop",
    "a".repeat(50000),
    "TikTok",
    true,
  );
  assert.equal(cards.at(-1)?.date, "2027-01-05");
  assert.equal(cards[6].intent, "Sell");
  assert.equal(cards.filter((c) => c.kind === "carousel").length, 3);
  assert.deepEqual(planSchema.parse({ ...emptyWeek, cards }).cards, cards);
  assert.throws(() => planWeek("2026-02-29", "Test", "", "Instagram", false));
  assert.ok(
    planWeek("2028-02-28", "Test", "", "Instagram", false).every(
      (c) => c.intent !== "Sell",
    ),
  );
});
const post: Post = {
  id: "p",
  title: "test",
  platform: "Instagram",
  format: "Reel",
  published: new Date(1),
  reach: 100,
  likes: 5,
  saves: 3,
  shares: 1,
  comments: 1,
};
test("orders count once by currency and cannot be assigned to future posts", () => {
  const order = {
    id: "a",
    paid: new Date(2),
    amount: 100,
    label: "Workshop",
    currency: "USD",
  };
  const sums = attribution(
    [post],
    [
      order,
      order,
      { ...order, id: "b", currency: "EUR" },
      { ...order, id: "c", paid: new Date(0) },
      { ...order, id: "d" },
    ],
    { a: "p", b: "p", c: "p" },
  );
  assert.deepEqual(
    sums.map((g) => [g.post?.id, g.currency, g.amount]),
    [
      ["p", "USD", 100],
      ["p", "EUR", 100],
      [undefined, "USD", 200],
    ],
  );
});
test("comparison requires distinct comparable posts and positive reach", () => {
  assert.equal(compare(post, post), undefined);
  for (const patch of [
    { reach: 0 },
    { platform: "TikTok" },
    { format: "Photo" },
  ])
    assert.equal(compare(post, { ...post, id: "b", ...patch }), undefined);
  assert.equal(compare(post, { ...post, id: "b", likes: 3 })?.difference, 2);
  assert.deepEqual(
    packageText(["a", "b", "c"], "caption").map((x) => x.name),
    ["Instagram", "TikTok", "LinkedIn", "Threads", "Email", "Stories"],
  );
});
test("montage options stay within source bounds without overlapping footage", () => {
  const sources = [4, 7].map((duration) => ({
    duration,
    url: "",
    name: "fixture",
    samples: [{ quality: 90, time: 2, image: "" }],
  }));
  const timing = [0, 1, 2, 3, 4].map((i) => ({
    start: i * 3,
    end: i * 3 + 3,
    text: "",
  }));
  for (const style of ["Sequential", "Highlights", "Fast montage"] as const) {
    const shots = alternateCut(sources, timing, style);
    assert.equal(cutDuration(shots), 11);
    for (const [i, s] of shots.entries()) {
      assert.ok(
        s.start >= 0 &&
          s.start + s.length <= sources[s.source].duration &&
          s.beat < 5,
      );
      if (style === "Fast montage") assert.ok(s.length <= 1.5);
      assert.ok(
        shots
          .slice(i + 1)
          .every(
            (t) =>
              t.source !== s.source ||
              t.start >= s.start + s.length ||
              s.start >= t.start + t.length,
          ),
      );
    }
  }
});
test("weekly free drafts have seven distinct hooks and use transcript excerpts", () => {
  const cards = planWeek(
    "2027-01-01",
    "Plan your first workshop",
    "Make a list of attendees.",
    "Instagram",
    false,
  );
  const drafts = cards.map((card, weekIndex) =>
    localDraft(
      {
        ...card,
        topic: card.brief,
        weekIndex,
        key: crypto.randomUUID(),
        count: 8,
        ai: false,
      },
      {} as Profile,
    ),
  );
  assert.equal(new Set(drafts.map((d) => d.lines[0])).size, 7);
  for (const draft of drafts) {
    assert.ok(draft.lines[0].split(/\s+/).length < 12);
    assert.match(draft.caption, /list of attendees/);
  }
});
test("review calendar includes date boundaries and omits user content", () => {
  const cards = planWeek(
    "2026-12-31",
    "Private topic",
    "Personal excerpt",
    "Instagram",
    false,
  );
  const ics = reviewCalendar(cards, new Date(0), crypto.randomUUID());
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 7);
  assert.ok(
    ics.includes("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101"),
  );
  assert.doesNotMatch(ics, /Private|Personal/);
});
test("caption imports exclude timing and voice suggestions are bounded", () => {
  assert.equal(
    transcriptText(
      "test.vtt",
      "WEBVTT\n\n00:00.000 --> 00:02.000\n<i>Test</i>\n\n00:02.000 --> 00:03.000\nAgain",
    ),
    "Test\nAgain",
  );
  assert.throws(() => transcriptText("bad.srt", "1"));
  assert.throws(() => transcriptText("test.txt", "test\0"));
  assert.ok(
    voiceGuide(Array(5).fill({ ...post, title: "word ".repeat(70) })).length <=
      450,
  );
});

import { formatEvidence, campaignDates, campaignCards } from "../lib/director";
test("monthly strategy respects the measured account sample and resists one viral outlier", () => {
  const now = new Date(10000);
  const rows = [
    post,
    post,
    { ...post, likes: 500 },
    ...Array(3).fill({ ...post, format: "Carousel", likes: 10, saves: 1 }),
    { ...post, platform: "TikTok", likes: 1000 },
    { ...post, published: new Date(10001), likes: 1000 },
  ];
  assert.equal(
    formatEvidence(rows, "Instagram", "Engagement", now).preferred,
    "carousel",
  );
  assert.equal(
    formatEvidence(rows, "Instagram", "Saves", now).preferred,
    "reel",
  );
  assert.equal(
    formatEvidence(rows.slice(1), "Instagram", "Engagement", now).preferred,
    undefined,
  );
  assert.equal(
    formatEvidence(rows, "Instagram", "Engagement", new Date(100 * 86400000))
      .preferred,
    undefined,
  );
});
test("monthly plans skip occupied days, retain 30 distinct local hooks and round-trip", () => {
  const dates = campaignDates("2028-02-01", 7, []);
  assert.equal(dates.length, 30);
  assert.equal(dates.at(-1), "2028-03-01");
  const partial = campaignDates(dates[0], 3, [dates[0]]);
  assert.equal(partial.length, 13);
  assert.ok(!partial.includes(dates[0]));
  assert.deepEqual(campaignDates(dates[0], 7, dates), []);
  const cards = campaignCards(
    dates,
    "Planning a workshop",
    "",
    "Instagram",
    true,
    "carousel",
  );
  assert.equal(cards.filter((c) => c.kind === "carousel").length, 20);
  assert.equal(cards.filter((c) => c.intent === "Sell").length, 6);
  assert.deepEqual(planSchema.parse({ ...emptyWeek, cards }).cards, cards);
  const clips = campaignCards(
    dates,
    "Planning a workshop",
    "",
    "TikTok",
    false,
    "reel",
  );
  assert.equal(clips.filter((c) => c.kind === "reel").length, 20);
  assert.ok(clips.every((c) => c.intent !== "Sell" && c.platform === "TikTok"));
  const hooks = cards.map(
    (card, i) =>
      localDraft(
        {
          ...card,
          topic: card.brief,
          weekIndex: i % 7,
          campaignAngle: card.angle,
          key: crypto.randomUUID(),
          count: 8,
          ai: false,
        },
        {} as Profile,
      ).lines[0],
  );
  assert.equal(new Set(hooks).size, 30);
});

test("spoken paragraphs without punctuation distribute across all seven drafts", () => {
  const source = Array.from({ length: 70 }, (_, i) => "word" + i).join(" ");
  const cards = planWeek("2026-11-01", "Workshop", source, "Instagram", false);
  assert.ok(cards[0].brief.endsWith("word9"));
  assert.ok(cards[6].brief.endsWith("word69"));
});
