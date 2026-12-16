import { arrange, edit, savedEdit, startEdits, step } from "../lib/draft-edits";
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

test("typing groups, saves and new edits preserve the correct undo branch", () => {
  const first = edit(
    startEdits(base),
    { ...base, caption: "A" },
    "caption",
    10,
  );
  const typed = edit(first, { ...base, caption: "AB " }, "caption", 320);
  const saved = { ...base, caption: "AB" };
  const confirmed = savedEdit(typed, typed.data, saved);
  assert.equal(step(confirmed, "undo").data, base);
  const next = edit(confirmed, { ...base, caption: "ABC" }, "caption", 330);
  assert.equal(savedEdit(next, typed.data, saved), next);
  const undone = step(next, "undo");
  assert.equal(undone.data, saved);
  assert.equal(step(undone, "redo").data, next.data);
  const branch = edit(undone, base, "", 390);
  assert.equal(step(branch, "redo"), branch);
  assert.equal(step(branch, "undo").data, saved);
});
test("separate fields and pauses create steps with a bounded history", () => {
  let s = startEdits(base);
  for (let i = 1; i <= 60; i++) {
    s = edit(s, { ...base, caption: String(i) }, "caption", i * 1000);
  }
  assert.equal(s.past.length, 50);
  const changed = edit(s, { ...s.data, duration: 45 }, "duration", 60001);
  assert.equal(step(changed, "undo").data, s.data);
});
test("slide controls preserve input and enforce export limits", () => {
  const lines = [...base.lines, "CTA"];
  assert.equal(arrange(lines, 0, "up"), undefined);
  assert.equal(arrange(lines, 5, "down"), undefined);
  assert.equal(arrange(lines, 0, "remove"), undefined);
  const inserted = arrange(lines, 5, "insert")!;
  assert.equal(inserted.lines[6], "");
  assert.deepEqual(arrange(inserted.lines, 6, "remove"), { lines, index: 5 });
  const copy = arrange(lines, 1, "duplicate")!;
  assert.equal(copy.lines[2], "Setup");
  assert.equal(lines[2], "Method");
  const full = lines.concat(lines.slice(0, 4));
  assert.equal(arrange(full, 1, "insert"), undefined);
  assert.equal(arrange(full, 1, "duplicate"), undefined);
});
test("a competing edit on a moved slide keeps both full sequences available", () => {
  const original: Draft = {
    ...base,
    kind: "carousel",
    lines: [...base.lines, "CTA"],
  };
  const mine = {
    ...original,
    lines: arrange(original.lines, 1, "down")!.lines,
  };
  const remote = {
    ...original,
    caption: "New",
    lines: original.lines.map((v, i) => (i === 1 ? "New setup" : v)),
  };
  const result = reconcileDraft(original, mine, remote);
  assert.equal(result.conflicts[0].label, "Sequence");
  assert.deepEqual(result.draft.lines, mine.lines);
  assert.equal(result.draft.caption, "New");
  assert.deepEqual(
    reconcileDraft(original, mine, remote, true).draft.lines,
    remote.lines,
  );
});

import { slideDefaults, layoutAt, arrangeLayouts } from "../lib/draft-edits";
test("layouts follow the slide and concurrent reordering requires conflict resolution", () => {
  const a: Draft = {
    ...base,
    kind: "carousel",
    lines: [...base.lines, "Final"],
  };
  const layout = { ...slideDefaults, scale: 125 };
  const b = { ...a, style: { ...a.style, layouts: [layout] } };
  assert.notEqual(draftSignature(a), draftSignature(b));
  assert.equal(layoutAt(b, 0).size, 105);
  assert.equal(layoutAt(b, 1).size, 84);
  assert.equal(arrangeLayouts(b, 0, "down")?.[1], layout);
  assert.equal(arrangeLayouts(b, 0, "duplicate")?.[1], layout);
  assert.equal(arrangeLayouts(b, 0, "insert")?.[1], null);
  const c = { ...a, lines: arrange(a.lines, 0, "down")!.lines };
  const result = reconcileDraft(a, b, c);
  assert.equal(result.conflicts[0].label, "Slides and layout");
  assert.equal(result.draft.lines[0], a.lines[0]);
  assert.equal(reconcileDraft(a, b, c, true).draft.style.layouts, undefined);
});
