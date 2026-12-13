import test from "node:test";
import assert from "node:assert/strict";
import { captionMatches, replaceCaptions } from "../lib/caption-search";
import { omitWord, type Word } from "../lib/edit";

const timed = (...terms: string[]): Word[] =>
  terms.map((word, i) => ({ word, start: i, end: i + 0.8 }));
test("caption search matches whole timed entries, preserving quotes, punctuation and Unicode", () => {
  const original = timed("“CAFÉ!”", "cafe\u0301", "caféteria", "C++", "@café");
  const matches = captionMatches(original, " café ");
  assert.deepEqual([...matches.keys()], [0, 1]);
  const result = replaceCaptions(original, matches, " My   Café ", true)!;
  assert.deepEqual(
    result,
    timed("“My Café!”", "My Café", "caféteria", "C++", "@café"),
  );
  assert.equal(original[0].word, "“CAFÉ!”");
  assert.deepEqual([...captionMatches(original, "C++").keys()], [3]);
  assert.equal(captionMatches(original, " ").size, 0);
});
test("bad replacements leave the entire transcript intact", () => {
  const words = timed("blue", "blue.");
  const matches = captionMatches(words, "blue");
  for (const replacement of ["  ", "x".repeat(100)])
    assert.equal(
      replaceCaptions(words, matches, replacement, false),
      undefined,
    );
  assert.deepEqual(words, timed("blue", "blue."));
});
test("replacing a filler or introducing one preserves the current edit, including manual choices", () => {
  for (const [from, to] of [
    ["Blue", "um"],
    ["um", "Blue"],
  ]) {
    const words = timed(from, from, from);
    words[1].decision = "cut";
    words[2].decision = "keep";
    for (const enabled of [true, false]) {
      const next = replaceCaptions(
        words,
        captionMatches(words, from),
        to,
        enabled,
      )!;
      assert.deepEqual(
        next.map((w) => omitWord(w, enabled)),
        words.map((w) => omitWord(w, enabled)),
      );
      assert.equal(next[1].decision, "cut");
      assert.equal(next[2].decision, "keep");
      assert.equal(words[0].decision, undefined);
    }
  }
});
