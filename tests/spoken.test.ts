import { test } from "node:test";
import assert from "node:assert/strict";
import { spokenSlides } from "../lib/ai/spoken";

test("Dictation preserves the full text and slide limits", () => {
  for (const text of [
    "First, move the light. Next, check the shadows. Finally, turn the camera.",
    "Repeat this point with some detail. ".repeat(47),
    "What did you learn?\nAdd your answer.",
  ]) {
    const result = spokenSlides(text, 9);
    assert.ok(result);
    assert.equal(result.join(" "), text.trim().replace(/\s+/g, " "));
    assert.ok(result.length <= 9 && result.every((s) => s.length <= 240));
    assert.ok(result[0].split(" ").length <= 11);
  }
});
test("Oversize notes never silently lose words", () => {
  assert.equal(spokenSlides("long ".repeat(350), 5), null);
  assert.equal(spokenSlides("a".repeat(241), 9), null);
});
test("Short spoken points become separate slides when they fit", () => {
  assert.deepEqual(
    spokenSlides(
      "Try a warmer light. Place it near the window. Then step closer.",
      5,
    ),
    ["Try a warmer light.", "Place it near the window.", "Then step closer."],
  );
});
