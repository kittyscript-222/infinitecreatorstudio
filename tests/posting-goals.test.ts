import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseGoals,
  postingProgress,
  encouragement,
} from "../lib/posting-goals";
test("goals can be independent, combined or cleared", () => {
  const form = new FormData();
  form.set("weekly", "5");
  form.set("daily", "");
  assert.equal(parseGoals(form).daily, undefined);
  form.set("daily", "2");
  assert.deepEqual(parseGoals(form), { daily: 2, weekly: 5 });
  form.set("weekly", "");
  assert.equal(parseGoals(form).daily, 2);
  form.set("daily", "");
  assert.equal(parseGoals(form).weekly, undefined);
  for (const v of ["0", "-1", "2.4", "NaN", "1000", "1e2"]) {
    form.set("daily", v);
    assert.throws(() => parseGoals(form));
  }
  form.delete("daily");
  assert.throws(() => parseGoals(form));
});
const dates = (...times: string[]) => times.map((t) => new Date(t));
test("local Sunday excludes upcoming Monday and counts multiple slots separately", () => {
  const now = new Date("2026-01-05T03:00Z");
  const p = postingProgress(
    now,
    "America/Lima",
    dates(
      "2025-12-29T04:59Z",
      "2025-12-29T05:00Z",
      "2026-01-05T02:59Z",
      "2026-01-05T03:00Z",
      "2026-01-05T03:01Z",
    ),
    dates(
      "2026-01-05T03:00Z",
      "2026-01-05T03:10Z",
      "2026-01-05T04:59Z",
      "2026-01-05T05:00Z",
    ),
  );
  assert.deepEqual(p.daily, { published: 2, scheduled: 2 });
  assert.deepEqual(p.weekly, { published: 3, scheduled: 2 });
});
test("Monday reset follows the workspace clock after daylight saving", () => {
  const p = postingProgress(
    new Date("2026-03-09T04:01Z"),
    "America/New_York",
    dates("2026-03-09T03:59Z", "2026-03-09T04:00Z"),
    dates("2026-03-10T04:00Z"),
  );
  assert.deepEqual(p.daily, { published: 1, scheduled: 0 });
  assert.deepEqual(p.weekly, { published: 1, scheduled: 1 });
});
test("a covered schedule never earns published credit", () => {
  assert.match(
    encouragement(5, { published: 1, scheduled: 3 }, "this week"),
    /1 more post /,
  );
  assert.match(
    encouragement(5, { published: 1, scheduled: 4 }, "this week"),
    /planned enough/,
  );
  assert.match(
    encouragement(5, { published: 6, scheduled: 0 }, "this week"),
    /Goal reached/,
  );
});
