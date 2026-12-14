import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Profile } from "../lib/brand";
import { localDraft } from "../lib/ai/local";
import {
  answersSchema,
  fromBrand,
  customerGuidance,
  withCustomer,
  targetId,
} from "../lib/customers";
import { requestSchema } from "../lib/ai/model";
const id = randomUUID();
const answers = {
  ...fromBrand(),
  who: "First-time hosts",
  problem: "Nobody signs up.",
  desire: "Fill ten seats",
  language: "my first ten seats\nempty room",
  objections: [
    {
      concern: "Can I miss the live session?",
      answer: "A recording is included.",
    },
  ],
};
test("Post choices take priority, then original post, then product. Explicit studio reader opts out.", () => {
  const other = randomUUID();
  assert.equal(targetId(id, other, other), id);
  assert.equal(targetId(null, other, id), null);
  assert.equal(targetId(undefined, other, id), other);
  assert.equal(targetId(undefined, undefined, id), id);
});
test("The selected reader replaces audience facts, preserves voice, and keeps objections paired", () => {
  const p = withCustomer(
    {
      voiceSummary: "Informal",
      audienceSituation: "don't use this",
      audienceNot: "retired",
    } as Profile,
    { id, name: "Workshop hosts", revision: 1, archived: false, answers },
  );
  assert.equal(p.audienceName, "Workshop hosts");
  assert.equal(p.audienceSituation, "");
  assert.equal(p.voiceSummary, "Informal");
  assert.equal(p.audienceNot, "");
  assert.deepEqual(customerGuidance(answers).objections, answers.objections);
  assert.deepEqual(customerGuidance(answers).phrases, [
    "my first ten seats",
    "empty room",
  ]);
  assert.equal(
    answersSchema.safeParse({
      ...answers,
      objections: [{ concern: "Cost?", answer: "" }],
    }).success,
    false,
  );
  const req = requestSchema.parse({
    key: randomUUID(),
    topic: "Planning a workshop",
    intent: "Sell",
    platform: "Instagram",
    mode: "Teach",
    count: 7,
    ai: false,
    avatarId: id,
    kind: "carousel",
  });
  const draft = localDraft(req, p, "Workshop", undefined, undefined, answers);
  assert.deepEqual(draft.lines.slice(1, 4), [
    "my first ten seats",
    "Can I miss the live session?",
    "A recording is included.",
  ]);
});
