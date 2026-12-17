import test from "node:test";
import assert from "node:assert/strict";
import { directorPlan, ideaKey, type Activity } from "../lib/director-plan";
import { starterIdeas, type PostIdea } from "../lib/post-ideas";
const base: Parameters<typeof directorPlan>[0] = {
  now: new Date("2026-03-08T04:00:00Z"),
  zone: "America/New_York",
  ideas: starterIdeas,
  goal: "Saves",
  posts: [],
  activity: [],
  decisions: [],
  canSell: false,
};
const piece: Activity = {
  id: "1",
  title: "Tomorrow’s post",
  kind: "reel",
  review: "draft",
  intent: "Grow",
  scheduled: null,
  topic: null,
  key: null,
  day: null,
};
const published = {
  title: "Past post",
  id: "past",
  platform: "Instagram",
  format: "Reel",
  reach: 200,
  likes: 20,
  saves: 10,
  comments: 1,
  shares: 1,
  intent: "Grow",
  published: new Date("2026-03-02T12:00:00Z"),
};
test("A fresh week has seven distinct ideas, no unsupported sales, and respects local daylight saving changes", () => {
  const { days } = directorPlan(base);
  assert.equal(days[0].date, "2026-03-07");
  assert.equal(days[6].date, "2026-03-13");
  assert.equal(new Set(days.map((d) => d.pick!.key)).size, 7);
  assert.equal(days.filter((d) => d.intent === "Brand").length, 3);
  const sell: PostIdea = {
    ...starterIdeas[0],
    origin: "Your offer",
    intent: "Sell",
    title: "Workshop",
  };
  const ideas = [sell, ...starterIdeas];
  assert.ok(
    !directorPlan({ ...base, ideas }).days.some((d) => d.intent === "Sell"),
  );
  assert.ok(
    directorPlan({ ...base, ideas, canSell: true }).days.some(
      (d) => d.intent === "Sell",
    ),
  );
});
test("Pins reserve future ideas, skips expire, and calendar coverage takes priority", () => {
  const key = ideaKey(starterIdeas[0]);
  const other = ideaKey(starterIdeas[1]);
  const { days } = directorPlan({
    ...base,
    decisions: [
      { key, date: "2026-03-13", action: "keep" },
      { key: other, date: "2026-03-07", action: "skip" },
    ],
    posts: [{ ...published, published: base.now }],
    activity: [
      { ...piece, scheduled: new Date("2026-03-09T03:00:00Z") },
      { ...piece, key: ideaKey(starterIdeas[2]), day: "2026-03-09" },
    ],
  });
  assert.deepEqual(
    days.slice(0, 3).map((d) => d.status),
    ["Posted", "Planned", "Draft"],
  );
  assert.equal(days[2].href, "/reels/1");
  assert.equal(days[6].status, "Kept");
  assert.equal(days[6].pick?.key, key);
  assert.ok(
    !days.slice(0, 6).some((d) => d.pick?.key === key || d.pick?.key === other),
  );
  assert.equal(
    directorPlan({
      ...base,
      decisions: [{ key, date: "2026-01-01", action: "skip" }],
    }).days[0].pick?.key,
    key,
  );
});
test("Historical gaps and credible format comparisons affect the next suggestion", () => {
  const posts = Array.from({ length: 6 }, (_, i) => ({
    ...published,
    id: String(i),
    format: i < 3 ? "Reel" : "Carousel",
    saves: i < 3 ? 10 : 1,
  }));
  const plan = directorPlan({
    ...base,
    posts: [...posts, { ...published, intent: "Unclassified" }],
  });
  assert.equal(plan.total, 6);
  assert.equal(plan.days[0].intent, "Brand");
  assert.equal(plan.days[0].pick?.format, "reel");
  assert.match(plan.days[0].pick!.evidence, /5.00% for 4 reels/);
  assert.equal(
    directorPlan({
      ...base,
      ideas: starterIdeas.filter((i) => i.starterId !== "voice"),
      posts: [...posts.slice(0, 5), { ...posts[5], reach: 50 }],
    }).days[0].pick?.format,
    "carousel",
  );
});
test("Related approvals and change requests affect otherwise comparable research", () => {
  const ideas = ["Spring garden planning", "Winter seed storage"].map(
    (title) => ({ ...starterIdeas[0], title, origin: "Trend Radar" }),
  );
  const topic = "Winter seed storage tips";
  const approved = directorPlan({
    ...base,
    ideas,
    activity: [{ ...piece, topic, review: "approved" }],
  });
  assert.equal(approved.days[0].title, ideas[1].title);
  assert.match(approved.days[0].pick!.reason, /approval/);
  const revised = directorPlan({
    ...base,
    ideas: ideas.reverse(),
    activity: [{ ...piece, topic, review: "changes" }],
  });
  assert.equal(revised.days[0].title, "Spring garden planning");
});
test("Research connected to a strong post can surface before an unrelated trend", () => {
  const ideas = [
    "Garden planning for spring",
    "A seed storage checklist",
    "Winter seed storage",
  ].map((title, i) => ({
    ...starterIdeas[0],
    title,
    origin: i === 2 ? "Follow-up" : "Trend Radar",
  }));
  const plan = directorPlan({
    ...base,
    ideas,
    decisions: [{ key: ideaKey(ideas[2]), date: "2026-03-05", action: "skip" }],
  });
  assert.equal(plan.days[0].title, ideas[1].title);
  assert.match(plan.days[0].pick!.reason, /Winter seed storage/);
});
