import test from "node:test";
import assert from "node:assert/strict";
import { distinctHooks, draftHooks } from "../lib/draft-hooks";
import { pillarIdeas, starterIdeas } from "../lib/post-ideas";
import { localDraft } from "../lib/ai/local";
import { copySchema, requestSchema } from "../lib/ai/model";
import { keepOpening } from "../lib/creative-transfer";
import { lint } from "../lib/ai/lint";
import type { Profile } from "../lib/brand";

test("The editor skips near duplicates, multi-line and overlong hooks", () => {
  assert.deepEqual(
    distinctHooks([
      " One idea. ",
      "one idea?",
      "TWO\nlines",
      "word ".repeat(12),
      "Try this",
      "three things",
      "another one",
    ]),
    ["One idea.", "Try this", "three things"],
  );
});
test("Every starter has a complete carousel and reel with three interchangeable hooks", () => {
  for (const idea of [
    ...starterIdeas,
    {
      starterId: "follow-up",
      topic: "Better phone lighting",
      mode: "List",
      intent: "Grow",
      platform: "Instagram",
    },
  ]) {
    for (const kind of ["carousel", "reel"]) {
      const input = requestSchema.parse({
        ...idea,
        key: crypto.randomUUID(),
        kind,
        count: 6,
        ai: false,
      });
      const copy = copySchema.parse(localDraft(input, {} as Profile));
      assert.equal(copy.lines.length, kind === "carousel" ? 6 : 5);
      const hooks = draftHooks(copy.lines[0], copy.variants);
      assert.equal(hooks.length, 3);
      assert.deepEqual(hooks, copy.variants);
      for (const hook of hooks) {
        const updated = keepOpening(copy, hook);
        assert.equal(updated.lines[0], hook);
        assert.equal(updated.caption.split("\n")[0], hook);
        assert.deepEqual(updated.lines.slice(1), copy.lines.slice(1));
        assert.equal(
          lint(
            [
              ...updated.lines,
              updated.caption,
              updated.angle,
              ...updated.variants,
            ].join("\n"),
          ),
          "",
        );
      }
    }
  }
});

test("Content pillars provide topics without blank or duplicate suggestions", () => {
  assert.equal(pillarIdeas(null).length, 0);
  const ideas = pillarIdeas([
    "Lighting",
    "lighting setups",
    "Lighting",
    "",
    " Camera settings",
  ]);
  assert.equal(ideas.length, 3);
  assert.ok(ideas[0].topic.includes("Lighting"));
  assert.ok(ideas[2].topic.includes("Camera settings"));
});
