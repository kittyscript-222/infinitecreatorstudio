import assert from "node:assert/strict";
import { test } from "node:test";
import { localRetakes } from "../lib/local-retakes";
import type { Word } from "../lib/edit";
function timed(text: string): Word[] {
  return text
    .split(" ")
    .map((word, i) => ({ word, start: i / 2, end: i / 2 + 0.4 }));
}
test("local retakes keep the second take and ignore punctuation and case", () => {
  assert.deepEqual(
    localRetakes(timed("Here we go, here we go! Next one next one.")),
    [
      { first: 0, last: 2, reason: "repeated take" },
      { first: 6, last: 7, reason: "repeated take" },
    ],
  );
  assert.deepEqual(localRetakes(timed("yes yes yes yes")), []);
  assert.deepEqual(localRetakes(timed("go now go later")), []);
});
test("local retakes respect manual edits and long pauses", () => {
  const words = timed("go now go now");
  words[3].decision = "cut";
  assert.deepEqual(localRetakes(words), []);
  delete words[3].decision;
  words[1].decision = "keep";
  assert.deepEqual(localRetakes(words), []);
  delete words[1].decision;
  for (const w of words.slice(2)) {
    w.start += 3;
    w.end += 3;
  }
  assert.deepEqual(localRetakes(words), []);
});
