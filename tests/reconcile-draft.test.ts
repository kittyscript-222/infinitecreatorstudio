import test from "node:test";
import assert from "node:assert/strict";
import { type Draft } from "../lib/ai/model";
import {
  reconcileDraft,
  withCurrent,
  draftSignature,
} from "../lib/reconcile-draft";

const base: Draft = {
  lines: ["Hook", "Setup", "Method", "Example", "Close"],
  caption: "Original",
  topic: "A short reel",
  kind: "reel",
  source: "fixture",
  mode: "Story",
  reader: "Creators",
  intent: "Grow",
  platform: "Instagram",
  duration: 30,
  style: {
    fonts: "Sans",
    alignment: "left",
    palette: ["#ffffff", "#111111", "#333333"],
    size: 84,
  },
  links: [],
  variants: ["a", "b", "c"],
  angle: "",
};
test("a history response from a later transaction cannot silently replace the current revision", () => {
  const current = { data: base, version: 2 };
  const history = withCurrent(current, [
    { version: 3, data: { ...base, caption: "Other edit" } },
    current,
    { version: 1, data: base },
  ]);
  assert.deepEqual(
    history.map((item) => item.version),
    [2, 1],
  );
  assert.equal(withCurrent(current, [])[0], current);
});
test("combining draft changes keeps independent lines, style edits and timing intact", () => {
  const mine = {
    ...base,
    lines: ["Edited", ...base.lines.slice(1)],
    style: { ...base.style, size: 60 },
  };
  const other = {
    ...base,
    caption: "New caption",
    lines: [...base.lines.slice(0, 4), "Another close"],
    style: { ...base.style, alignment: "center" as const },
  };
  const { draft, conflicts } = reconcileDraft(base, mine, other);
  assert.deepEqual(conflicts, []);
  assert.deepEqual(draft.lines, [
    "Edited",
    "Setup",
    "Method",
    "Example",
    "Another close",
  ]);
  assert.equal(draft.style.size, 60);
  assert.equal(draft.style.alignment, "center");
  assert.equal(draft.caption, "New caption");
  assert.equal(draftSignature(base), draftSignature({ ...base, cuts: null }));
});
test("overlapping edits require a choice and timing is resolved as one unit", () => {
  const mine = {
    ...base,
    duration: 15,
    caption: "My caption",
    lines: [...base.lines.slice(0, 4), "Ending"],
  };
  const other = { ...base, cuts: [4, 7, 19, 26], caption: "Team caption" };
  const result = reconcileDraft(base, mine, other);
  assert.deepEqual(
    result.conflicts.map((c) => c.label),
    ["Length and cue times", "Caption"],
  );
  assert.equal(result.draft.cuts, null);
  assert.equal(result.draft.duration, 15);
  const saved = reconcileDraft(base, mine, other, true);
  assert.deepEqual(saved.draft.cuts, other.cuts);
  assert.equal(saved.draft.duration, 30);
  assert.equal(saved.draft.caption, other.caption);
  assert.equal(saved.draft.lines.at(-1), "Ending");
});
