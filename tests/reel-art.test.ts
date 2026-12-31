import { test } from "node:test";
import assert from "node:assert/strict";
import { artSchema, initialArt, makeSections, locate } from "../lib/reel-art";
test("the storyboard preserves photo order across regeneration and fits the cut", () => {
  const sections = makeSections("First line\nSecond line", 15);
  assert.equal(sections.length, 5);
  const photos = Array.from(
    { length: 5 },
    (_, i) => new File(["test"], i + ".png", { type: "image/png" }),
  );
  sections[0].photos = photos;
  const art = { ...initialArt, sections };
  assert.ok(artSchema.safeParse(art).success);
  for (let i = 0; i < 5; i++)
    assert.equal(locate(sections, i + 0.1, 25)[0].slot, i);
  const next = makeSections("New title", 15, sections);
  assert.equal(next[0].text, "New title");
  assert.deepEqual(next[0].photos, photos);
  assert.equal(locate(next, 0, 15).at(-1)?.end, 15);
  sections[0].photos = [...photos, photos[0]];
  assert.equal(artSchema.safeParse(art).success, false);
});
test("bound section count and reject unknown animation identifiers", () => {
  assert.throws(() => makeSections("line\n".repeat(21), 30));
  assert.equal(
    artSchema.safeParse({ ...initialArt, animation: "unknown" }).success,
    false,
  );
});
