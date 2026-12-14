import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  measurements,
  editRequest,
  matchesObserved,
  change,
  engagement,
} from "../lib/measurements";
import { reportCsv, totals } from "../lib/performance-report";
import { examplePosts } from "../app/(studio)/performance/sample";

test("missing metrics are distinct from observed zeros", () => {
  const counts = { reach: 40, likes: 0, comments: 2, saves: 1, shares: 2 };
  assert.ok(matchesObserved({ likes: 0, comments: 2 }, counts));
  assert.ok(!matchesObserved({ likes: 1, comments: 2 }, counts));
  assert.ok(!matchesObserved({ saves: 0 }, counts));
  assert.equal(engagement(counts), 12.5);
  assert.equal(change(-0, " pts"), "0 pts");
  assert.equal(change(-0.003), "0");
  assert.equal(change(0.011), "+0.01");
  for (const value of [null, undefined, "", -1, NaN, 1.5, 2 ** 31])
    assert.equal(
      measurements.safeParse({ ...counts, likes: value }).success,
      false,
    );
  assert.equal(measurements.safeParse({ ...counts, reach: 0 }).success, false);
  const fill = {
    type: "complete",
    counts,
    connection: randomUUID(),
    external: "ig:123",
    format: "Reel",
  };
  assert.ok(editRequest.safeParse(fill).success);
  assert.equal(
    editRequest.safeParse({ ...fill, external: "recorded:123" }).success,
    false,
  );
  assert.equal(
    editRequest.safeParse({ type: "edit", id: randomUUID(), counts }).success,
    false,
  );
});
test("sample reports use real rankings and cannot be edited as saved posts", () => {
  const posts = examplePosts();
  assert.equal(posts.length, 12);
  assert.deepEqual(
    posts.map((p) => p.rank),
    posts.map((_, i) => i + 1),
  );
  for (const p of posts) {
    assert.ok(p.score >= 1 && p.score <= 10);
    assert.equal(
      editRequest.safeParse({ type: "edit", id: p.id, revision: 1, counts: p })
        .success,
      false,
    );
  }
});

test("filtered reports weight engagement by reach and never include internal account IDs", () => {
  const counts = { likes: 1, comments: 2, saves: 3, shares: 4 };
  assert.deepEqual(
    totals([
      { ...counts, reach: 5 },
      { ...counts, reach: 195 },
    ]),
    { average: 10, reach: 200, total: 20 },
  );
  assert.deepEqual(totals([]), { average: 0, reach: 0, total: 0 });
  const seed = { ...examplePosts()[0], source: "Synced" };
  for (const title of ["=2+2", "\t-1", "  \u200b@command", "＋1234", "=2,3"]) {
    const csv = reportCsv([{ ...seed, title }]);
    assert.ok(csv.includes("\"'" + title + '"'));
    assert.ok(!csv.includes(seed.id));
  }
  assert.ok(
    reportCsv([{ ...seed, title: 'A "new",\nline' }]).includes(
      '"A ""new"",\nline"',
    ),
  );
});
