import assert from "node:assert/strict";
import test from "node:test";
import {
  cuts,
  violations,
  writingRules,
  standard,
  type Copy,
} from "../lib/writing-rules";
import { qualitySummary, replay } from "../lib/quality-summary";
const copy: Copy = {
  kind: "reel",
  intent: "Grow",
  lines: ["Try writing today", "Put the notebook away"],
  caption: "Open your notebook",
  variants: ["Put the notebook away"],
};
test("Writing rules distinguish alternate hooks from beats and handle Unicode and punctuation", () => {
  const rules = {
    ...standard,
    hook: 3,
    banned: ["try writing"],
    noEmoji: true,
    noTags: true,
  };
  assert.deepEqual(
    violations(
      { ...copy, lines: ["Ｔry—WRITING today"], caption: "🌱 ＃Tip" },
      rules,
    ).map((i) => i.field),
    ["Opening", "Opening", "Caption", "Caption"],
  );
  assert.deepEqual(
    violations(copy, rules, true).map((i) => i.field),
    ["Opening", "Alternate opening"],
  );
  assert.equal(
    violations({ ...copy, lines: ["Retry writing"] }, rules).length,
    0,
  );
  assert.equal(writingRules.safeParse({ banned: ["..."] }).success, false);
  assert.equal(writingRules.safeParse({ hook: 12 }).success, false);
});
test("Optional checks distinguish sale closings and customer attribution", () => {
  const rules = { ...standard, salesAction: true, noTestimonials: true };
  const sale = { ...copy, intent: "Sell" as const };
  assert.equal(violations(copy, rules).length, 0);
  assert.equal(violations(sale, rules).length, 1);
  assert.equal(
    violations({ ...sale, caption: "Reply for the price" }, rules).length,
    0,
  );
  assert.equal(
    violations(
      { ...copy, caption: 'One client said "This worked for me."' },
      rules,
    ).length,
    1,
  );
});
test("Repeated removals count separate drafts, require a majority and ignore existing exclusions", () => {
  const edits = ["a", "b", "c", "d", "e"].map((id, i) => ({
    kind: "reel",
    id,
    original: ["A useful tip"],
    revised: ["A useful tip"],
    captionBefore: "Another secret",
    captionAfter: i < 3 ? "Take notes" : "Another secret",
  }));
  assert.deepEqual(cuts([edits[0], edits[0], edits[0]], []), []);
  assert.deepEqual(cuts(edits.slice(0, 4), []), [
    { phrase: "another secret", ids: ["a", "b", "c"], seen: 4 },
  ]);
  assert.deepEqual(cuts(edits, []), []);
  assert.deepEqual(cuts(edits.slice(0, 3), ["ANOTHER secret"]), []);
});
test("Replay catches corrections and regressions and separates time windows", () => {
  const bad = { ...copy, caption: "Why now?" };
  const row = {
    id: "a",
    review: "approved",
    original: bad,
    latest: copy,
    rounds: 1,
    recent: true,
  };
  const rows = [
    row,
    { ...row, id: "b", original: copy, latest: bad, recent: false },
  ];
  const [fixed, broken] = replay(rows, { ...standard, banned: ["why now"] });
  assert.equal(fixed.fixed, true);
  assert.equal(broken.introduced, true);
  const recent = qualitySummary(
    rows,
    [
      {
        recent: true,
        result: "repaired",
        count: 2,
        revision: 1,
        reason: "rules",
      },
      {
        recent: false,
        result: "passed",
        count: 1,
        revision: 1,
        reason: "none",
      },
    ],
    true,
  );
  assert.equal(recent.count, 2);
  assert.equal(recent.repaired, 2);
  assert.equal(recent.rounds, 1);
  assert.equal(recent.untouched, 0);
});
