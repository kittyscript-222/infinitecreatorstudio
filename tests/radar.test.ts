import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { formats } from "../lib/radar";
import { localDraft } from "../lib/ai/local";
import { check, requestSchema, draftSchema } from "../lib/ai/model";
import type { Profile } from "../lib/brand";
test("Every Radar example has a stable link and three usable hooks for both editors", () => {
  assert.equal(new Set(formats.map((f) => f.id)).size, formats.length);
  for (const f of formats) {
    assert.equal(new Set(f.hooks).size, 3);
    for (const topic of f.hooks)
      for (const kind of ["carousel", "idea"]) {
        const r = requestSchema.parse({
          key: randomUUID(),
          mode: "Teach",
          intent: f.intent,
          topic,
          kind,
          platform: f.platform,
          count: 7,
          ai: false,
          formatId: f.id,
        });
        const copy = localDraft(r, {} as Profile, "Workshop");
        const draft = draftSchema.parse({
          ...r,
          ...copy,
          reader: "",
          duration: 30,
          links: [],
          source: "template",
          style: {
            fonts: "Sans",
            palette: ["#ffffff", "#000000", "#ababab"],
            alignment: "left",
            size: 56,
          },
        });
        assert.equal(check(draft), "", f.id);
        assert.equal(copy.lines[0], topic, f.id);
      }
  }
});
