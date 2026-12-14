import { test } from "node:test";
import assert from "node:assert/strict";
import { contrast, templates, designSchema } from "../lib/design";
test("Ten distinct designs have readable type and valid defaults", () => {
  assert.equal(templates.length, 10);
  assert.equal(new Set(templates.map((t) => t.name)).size, 10);
  assert.equal(new Set(templates.map((t) => t.palette.join())).size, 10);
  for (const t of templates) {
    assert.ok(contrast(t.palette) >= 4.5, t.name);
    assert.equal(
      designSchema.safeParse({ ...t, palette: ["red", "blue", "white"] })
        .success,
      false,
    );
  }
});
