import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evidence,
  creativeSignal,
  margin,
  guidance,
  brain,
  costForm,
} from "../lib/intelligence";
import { youtubeBreakout } from "../lib/competitors";
import { transcriptHighlights } from "../lib/director";

test("Only comparable, mature posts inform the experiment and source copy stays private", () => {
  const now = new Date("2026-04-30T00:00Z");
  const posts = [1, 2, 10, 4].map((saves, i) => ({
    id: String(i),
    platform: "Instagram",
    format: "Carousel",
    title: "How did my private story end?",
    published: new Date(+now - 86400000 * 2),
    reach: 100,
    likes: 0,
    saves,
    shares: 4,
    comments: 1,
  }));
  const noise = { ...posts[0], saves: 80 };
  const sample = [
    ...posts,
    { ...noise, platform: "TikTok" },
    { ...noise, reach: 99 },
    { ...noise, published: now },
    { ...noise, published: new Date(0) },
  ];
  const [best] = evidence(sample, "Saves", now);
  assert.equal(best.count, 4);
  assert.equal(best.median, 3);
  assert.equal(best.lift, 7);
  assert.equal(evidence(sample, "Shares", now).length, 0);
  assert.equal(creativeSignal(sample, "TikTok", "Saves", now), undefined);
  const signal = creativeSignal(sample, "Instagram", "Saves", now);
  assert.equal(signal?.opening, "question");
  assert.ok(!JSON.stringify(signal).includes("private"));
});
test("Brand guidance requires opt-in and only passes editorial fields", () => {
  const memory = brain.parse({
    goal: "Saves",
    audience: "hosts",
    language: "",
    stories: "",
    beliefs: "",
    avoid: "",
    objections: "",
    useAI: false,
  });
  assert.equal(guidance(memory), undefined);
  const shared = guidance({ ...memory, useAI: true });
  assert.equal(shared?.audience, "hosts");
  assert.ok(shared && !("goal" in shared));
});
test("Margins use cents, reject missing amounts and handle clients without revenue", () => {
  const fields = {
    lead: "Team",
    month: "2026-05",
    fee: "1000",
    hours: "5",
    hourly: "60",
    expenses: "100",
  };
  const row = costForm.parse(fields);
  assert.deepEqual(margin(row), { cost: 40000, profit: 60000, percent: 60 });
  assert.deepEqual(margin({ ...row, fee: 0 }), {
    cost: 40000,
    profit: -40000,
    percent: null,
  });
  assert.equal(costForm.safeParse({ ...fields, hours: "" }).success, false);
});
test("Recording selections preserve sequence and skip repeated lines", () => {
  const first = "First I tried 7 different formats.",
    last = "I changed my mind after 3 months.";
  assert.deepEqual(
    transcriptHighlights(
      [first, first, "And some filler.", last].join("\n"),
      2,
    ),
    [first, last],
  );
  assert.deepEqual(transcriptHighlights("", 30), []);
});
test("Channel snapshots compute the median of real view counts and reject invalid handles", async () => {
  const previous = process.env.YOUTUBE_DATA_API_KEY;
  process.env.YOUTUBE_DATA_API_KEY = "fixture";
  try {
    const items = [50, 20, 80, 320, 30].map((n, i) => ({
      id: "abcdefghij" + i,
      snippet: {
        title: "Episode " + i,
        channelTitle: "Example",
        publishedAt: "2026-02-01T00:00:00Z",
      },
      statistics: { viewCount: String(n) },
    }));
    const responses = [
      {
        items: [
          { contentDetails: { relatedPlaylists: { uploads: "UU123456789" } } },
        ],
      },
      { items: items.map((v) => ({ contentDetails: { videoId: v.id } })) },
      { items },
    ];
    const send: typeof fetch = async (url) => {
      assert.ok(!String(url).includes("fixture"));
      return Response.json(responses.shift());
    };
    assert.equal(await youtubeBreakout("../bad", send), undefined);
    const row = await youtubeBreakout("@creator", send);
    assert.equal(row?.baseline, 50);
    assert.equal(row?.views, 320);
    assert.equal(row?.title, "Episode 3");
  } finally {
    if (previous === undefined) delete process.env.YOUTUBE_DATA_API_KEY;
    else process.env.YOUTUBE_DATA_API_KEY = previous;
  }
});
