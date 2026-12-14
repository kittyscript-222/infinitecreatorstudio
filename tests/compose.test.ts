import { fitOutline, OutlineTooLong } from "../lib/ai/local";
import { test } from "node:test";
import assert from "node:assert/strict";
import { referenceSchema, suggest, destination } from "../lib/compose";
test("Creator suggests an editable format and routes to the matching review screen", () => {
  assert.equal(suggest("Film a recipe"), "Reel");
  assert.equal(suggest("A story poll"), "Story");
  assert.equal(suggest("Email my subscribers"), "Newsletter");
  assert.equal(suggest("Three small habits"), "Carousel");
  assert.equal(destination("Story", "demo"), "/carousels/demo#stories");
  assert.equal(
    destination("Newsletter", "demo"),
    "/audience/campaigns?from=demo",
  );
});
test("Creator references allow only HTTPS with no embedded credentials", () => {
  for (const value of [
    "javascript:alert(0)",
    "//example.org",
    "https://me:pass@example.org",
    "data:text/html,test",
    "http://example.org",
  ])
    assert.equal(referenceSchema.safeParse(value).success, false);
  assert.ok(referenceSchema.safeParse("https://example.org/article").success);
});

test("Repurposing preserves every word and reports overflow instead of cutting a sentence", () => {
  const lines = Array.from({ length: 5 }, (_, i) =>
    ("Consider the light in scene " + i + ". ").repeat(4).trim(),
  );
  const frames = fitOutline(lines, 3);
  assert.equal(frames.join(" "), lines.join(" "));
  assert.ok(frames.length <= 3 && frames.every((f) => f.length <= 240));
  assert.throws(() => fitOutline(lines, 2), OutlineTooLong);
});
