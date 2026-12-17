import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { topicalExamples, radarExample } from "../lib/radar-topics";
import { discoveryOrder } from "../lib/radar-order";
import { formats } from "../lib/radar";
import { localDraft } from "../lib/ai/local";
import { check, requestSchema, draftSchema } from "../lib/ai/model";
import type { Profile } from "../lib/brand";
test("Every Radar example has a stable link and three usable hooks for both editors", () => {
  assert.equal(new Set(formats.map((f) => f.id)).size, formats.length);
  for (const f of [...formats, ...topicalExamples()]) {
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

test("Personal angles have stable IDs and cannot silently switch topics", () => {
  const pillars = ["Product photography", "gardening", "Product photography"];
  const cards = topicalExamples(pillars);
  assert.equal(cards.length, 12);
  assert.equal(new Set(cards.map((c) => c.id)).size, 12);
  for (const c of cards) {
    assert.ok(c.id.length <= 40);
    assert.deepEqual(radarExample(c.id, [...pillars].reverse()), c);
    assert.equal(radarExample(c.id, ["Other topic"]), undefined);
    assert.equal(new Set(c.hooks).size, 3);
  }
});
test("Discovery cycles through every example before repeating and respects profile history", () => {
  const profile = { pillars: ["Lighting"], winners: [], offerNames: [] };
  const pool = [...topicalExamples(profile.pillars), ...formats];
  let history: string[] = [];
  for (let i = 0; i < pool.length / 6; i++) {
    const result = discoveryOrder(pool, history, new Set(), [], profile);
    assert.ok(result.order.slice(0, 6).every((key) => !history.includes(key)));
    history = result.history;
  }
  assert.equal(history.length, pool.length);
  const next = discoveryOrder(pool, history, new Set(), [], profile);
  assert.deepEqual(next.order.slice(0, 6), history.slice(0, 6));
  const added = { ...pool[0], id: "new-research", date: "2026-04-05" };
  const changed = discoveryOrder(
    [added, ...pool],
    history,
    new Set(),
    [history[0]],
    profile,
  );
  assert.equal(changed.order[0], added.id);
  assert.ok(!changed.order.includes(history[0]));
});

test("A filtered feed rotates even when only two examples match", () => {
  const profile = { pillars: [], winners: [], offerNames: [] };
  const pool = formats.slice(0, 2);
  const first = discoveryOrder(pool, [], new Set(), [], profile);
  const second = discoveryOrder(pool, first.history, new Set(), [], profile);
  assert.deepEqual(second.order, [...first.order].reverse());
});
