import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { designSchema } from "../lib/design";
import { styleSchema } from "../lib/ai/model";
import {
  beatRole,
  canvasTypeface,
  files,
  selection,
  trios,
  typefaces,
} from "../lib/typefaces";

test("designs and draft exports share the same typeface options", () => {
  for (const name of typefaces) {
    assert.equal(designSchema.shape.fonts.parse(name), name);
    assert.equal(styleSchema.shape.fonts.parse(name), name);
    for (const face of selection(name))
      assert.ok(existsSync("public/typefaces/" + files[face]));
  }
  assert.equal(styleSchema.shape.fonts.safeParse("unknown").success, false);
  assert.equal(
    canvasTypeface("Barlow 700", 72, ""),
    '700 72px "Studio Barlow 700"',
  );
  assert.equal(canvasTypeface("Serif", 72, "fallback"), "fallback");
});
test("trios keep headline, accent and closing label in order", () => {
  for (const [name, group] of Object.entries(trios)) {
    assert.equal(group.length, 3);
    group.forEach((face, i) =>
      assert.ok(canvasTypeface(name, 60, "", beatRole(i, 3)).includes(face)),
    );
  }
});
