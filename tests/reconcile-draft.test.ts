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

import {
  fitBeats,
  fromReading,
  paceReview,
  splitSlide,
  replaceCopy,
  readableInk,
} from "../lib/draft-polish";
import { contrast } from "../lib/design";
import { openingReview, bestOpeningScore } from "../lib/radar";
import { check } from "../lib/ai/model";
import { subtitles } from "../lib/render";
test("timing is whole-second, bounded and respects highly unequal beats", () => {
  for (let duration = 15; duration <= 60; duration++) {
    const lines = [
      "One",
      "One two",
      "This is a detailed explanation of the entire method",
      "One",
      "One",
    ];
    const cuts = fitBeats(lines, duration)!;
    const d = { ...base, lines, cuts, duration };
    assert.equal(check(d), "");
    const review = paceReview(d, 150);
    assert.equal(
      review.reduce((n, b) => n + b.seconds, 0),
      duration,
    );
    assert.ok(review[2].seconds > review[1].seconds);
  }
  assert.equal(fitBeats(["", "a", "b", "c", "d"], 30), undefined);
});
test("rehearsal keeps real time, rejects colliding cues and carries into subtitles", () => {
  const timing = fromReading([3.1, 8.1, 12.7, 18, 21.4]);
  assert.deepEqual(timing, { duration: 21, cuts: [3, 8, 13, 18] });
  assert.match(
    subtitles({ ...base, ...timing }),
    /00:00:13,000 --> 00:00:18,000/,
  );
  for (const bad of [
    [1, 2, 3, 4, 10],
    [1, 1.1, 5, 10, 20],
    [2, 4, 6, 8, 61],
    [1, 2, 3, 19.8, 20],
    [1, 2, NaN, 4, 25],
  ])
    assert.equal(fromReading(bad), undefined);
});
test("splitting a slide keeps sentences, the photo crop and surrounding layouts", () => {
  const lines = [
    "One",
    "We closed the shop. We took the train.",
    "three",
    "four",
    "five",
    "six",
  ];
  const crop = { ...slideDefaults, focusX: 22 };
  const deck: Draft = {
    ...base,
    lines,
    kind: "carousel",
    style: { ...base.style, layouts: [null, crop, slideDefaults] },
  };
  const split = splitSlide(deck, 1)!;
  assert.deepEqual(split.lines.slice(1, 3), [
    "We closed the shop.",
    "We took the train.",
  ]);
  assert.deepEqual(split.style.layouts?.slice(1, 4), [
    crop,
    crop,
    slideDefaults,
  ]);
  assert.equal(
    splitSlide({ ...deck, lines: Array(10).fill(lines[1]) }, 2),
    undefined,
  );
  assert.equal(splitSlide(base, 1), undefined);
  assert.equal(deck.lines.length, 6);
});
test("replacement is literal, optionally skips caption and undoes as one change", () => {
  const d = {
    ...base,
    caption: "Hook",
    lines: ["Hook", "Hook again", ...base.lines.slice(2)],
  };
  const { next, count } = replaceCopy(d, "Hook", "$&", false);
  assert.equal(count, 2);
  assert.equal(next.caption, "Hook");
  assert.equal(next.lines[0], "$&");
  assert.equal(replaceCopy(d, "Hook", "New", true).count, 3);
  assert.deepEqual(step(edit(startEdits(d), next, "", 1), "undo").data, d);
  for (let i = 0; i < 256; i++) {
    const paper = "#" + i.toString(16).padStart(2, "0").repeat(3);
    assert.ok(contrast([paper, readableInk(paper)]) >= 4.5);
  }
});
test("opening scores reflect a selected line and sorting uses the best available option", () => {
  const options = ["Unlock your potential", "I moved the lamp three feet."];
  assert.ok(openingReview(options[0]).score < openingReview(options[1]).score);
  assert.equal(bestOpeningScore(options), openingReview(options[1]).score);
});
