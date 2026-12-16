import test from "node:test";
import assert from "node:assert/strict";
import {
  sendOpening,
  takeOpening,
  openingIssue,
  keepOpening,
} from "../lib/creative-transfer";
import { campaignReview } from "../lib/campaign-plan";
import type { Adaptation } from "../lib/campaign-pack";

test("opening can only be collected once by the intended editor and account", () => {
  let entry: string | null = null;
  const storage = {
    getItem: () => entry,
    setItem: (_: string, v: string) => {
      entry = v;
    },
    removeItem: () => {
      entry = null;
    },
  };
  const t = {
    user: "u",
    workspace: "team",
    brand: "studio",
    kind: "reel",
    post: "source",
  };
  const line = "We waited for the last train.";
  for (const field of Object.keys(t)) {
    const key = sendOpening(storage, t, line);
    assert.equal(
      takeOpening(storage, { ...t, [field]: "other" }, key),
      undefined,
    );
  }
  const key = sendOpening(storage, t, line);
  assert.equal(takeOpening(storage, t, "old"), undefined);
  assert.equal(takeOpening(storage, t, key), line);
  assert.equal(takeOpening(storage, t, key), undefined);
  const late = sendOpening(storage, t, line);
  entry = JSON.stringify({ ...JSON.parse(entry!), time: Date.now() - 901000 });
  assert.equal(takeOpening(storage, t, late), undefined);
});
test("draft keeps an exact approved line without rewriting unrelated caption text", () => {
  const draft = { lines: ["Before", "Evidence"], caption: "Before\n\nMore" };
  assert.deepEqual(keepOpening(draft, "After"), {
    lines: ["After", "Evidence"],
    caption: "After\n\nMore",
  });
  assert.equal(
    keepOpening({ ...draft, caption: "Beforehand" }, "After").caption,
    "Beforehand",
  );
  assert.equal(draft.lines[0], "Before");
  for (const bad of [
    "  ",
    "word ".repeat(12),
    "Two\nlines",
    "Unlock your potential",
    "x".repeat(241),
  ])
    assert.ok(openingIssue(bad));
  assert.equal(openingIssue("I moved the lamp three feet."), "");
});
test("review distinguishes intentional reuse, repeated wording and calendar collisions", () => {
  const base: Adaptation = {
    kind: "Reel",
    body: "A blue door.",
    date: "2029-01-01",
    approved: false,
    source: [0],
  };
  const long = "We painted the blue door in the kitchen three weeks ago";
  const { notes, repeats } = campaignReview([
    base,
    { ...base, body: "a BLUE door" },
    { ...base, kind: "Story" },
    { ...base, body: " ", date: "invalid" },
    { ...base, body: long },
    { ...base, body: long + " today", date: "2029-02-01" },
  ]);
  assert.deepEqual(repeats, [[1], [0], [], [], [5], [4]]);
  assert.equal(notes[2].length, 0);
  assert.equal(notes[3].length, 2);
  assert.ok(notes[0].some((n) => n.includes("date")));
  assert.match(notes[5][0], /word pairs/);
});
