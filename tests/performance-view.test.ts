import assert from "node:assert/strict";
import test from "node:test";
import { orderValue, postOrder, postWindow } from "../lib/performance-view";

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

test("compare adjacent lifetime post cohorts without double counting, crossing formats or using truncated windows", () => {
  const rows = [
    at(2),
    at(7),
    at(7.01),
    at(14),
    at(14.01),
    at(8, "Photo"),
    at(3, "Photo"),
  ];
  const { filtered, previous } = postWindow(rows, 7, "Reel", today);
  assert.deepEqual(filtered, rows.slice(0, 2));
  assert.deepEqual(
    previous,
    rows.slice(2, 4).map((r) => r.post),
  );
  assert.equal(postWindow(rows, 0, "", today).filtered.length, rows.length);
  assert.equal(postWindow(rows, 0, "", today).previous.length, 0);
  assert.equal(
    postWindow(rows, 7, "", today, +at(12).post.published).previous.length,
    0,
  );
  assert.equal(
    postWindow(rows, 7, "", today, +at(16).post.published).previous.length,
    3,
  );
  assert.equal(postWindow(rows, 7, "Story", today).filtered.length, 0);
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
