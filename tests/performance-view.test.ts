import { reportQuery } from "../lib/report-query";
import assert from "node:assert/strict";
import test from "node:test";
import { orderValue, postOrder } from "../lib/performance-view";

const today = Date.UTC(2026, 11, 14);
function at(age: number, format = "Reel") {
  return {
    post: {
      published: new Date(today - age * 86400000),
      format,
      reach: 200,
      likes: 2,
      saves: 5,
      shares: 4,
      comments: 0,
    },
  };
}

test("custom dates include the full last UTC day and override rolling windows", () => {
  const filter = reportQuery({
    from: "2024-02-28",
    to: "2024-02-29",
    days: "7",
    batch: "-1",
    channel: "other",
  });
  assert.equal(filter.days, 0);
  assert.equal(filter.start?.toISOString(), "2024-02-28T00:00:00.000Z");
  assert.equal(filter.end?.toISOString(), "2024-03-01T00:00:00.000Z");
  assert.equal(filter.batch, 1);
  assert.equal(filter.channel, "");
  assert.equal(reportQuery({ from: "2025-02-29" }).invalidDates, true);
  assert.equal(
    reportQuery({ days: "7" }, today).start?.getTime(),
    +at(7).post.published,
  );
});

test("ranking by volume and by response rate can surface different posts", () => {
  const a = at(2).post,
    b = { ...a, saves: 10, reach: 800 };
  assert.ok(orderValue(a, "saves") < orderValue(b, "saves"));
  assert.ok(orderValue(a, "savesRate") > orderValue(b, "savesRate"));
  assert.equal(orderValue(a, "sharesRate"), 20);
  assert.equal(orderValue(a, "commentsRate"), 0);
  assert.equal(postOrder("sharesRate"), "sharesRate");
  assert.equal(postOrder("toString"), "rank");
  assert.equal(postOrder("unknown"), "rank");
});
