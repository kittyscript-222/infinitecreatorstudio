import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { localBenchmark } from "../scripts/local-benchmark";
import { pool, provision } from "../lib/db/scoped";
import { integrateGuide } from "../lib/db/guide";
import { readGuideBrain } from "../lib/db/guide-profile";
import { intelligence } from "../lib/db/intelligence";
import { guideFields } from "../lib/guide-fields";
import { studio } from "../lib/db/studio";
import { fromBrand } from "../lib/customers";

test("Brand Brain round-trips full answers separately from writing notes, under the same revision lock", async (t) => {
  const root = new Client({ connectionString: localBenchmark().admin });
  await root.connect();
  const { id, person } = await provision(randomUUID() + "@example.test");
  t.after(async () => {
    await root.query("delete from workspaces where created_by=$1", [person.id]);
    await root.query("delete from users where id=$1", [person.id]);
    await root.end();
    await pool.end();
  });
  const account = randomUUID(),
    userId = person.id,
    read = () => readGuideBrain(userId, id, account);
  const submit = (payload: unknown) =>
    integrateGuide(userId, id, payload, account);
  const store = intelligence(userId, id, account).brain;
  // A legacy preference-only record must open and accept the first Guide import.
  const legacy = {
    useAI: false,
    adaptCopy: true,
    styleNotes: "Keep examples short.",
  };
  await root.query(
    "insert into account_kits(workspace_id,brand,kit) values($1,'studio/brain/all',$2)",
    [id, { value: legacy }],
  );
  const existing = await readGuideBrain(userId, id);
  assert.equal(existing.value?.goal, "Engagement");
  assert.equal(existing.value?.audience, "");
  assert.equal(existing.value?.adaptCopy, true);
  assert.deepEqual(
    existing.value,
    (await intelligence(userId, id).brain.read()).value,
  );
  const imported = await integrateGuide(
    userId,
    id,
    {
      userId,
      workspaceId: id,
      revision: 0,
      brain: {
        account: null,
        revision: 1,
        notes: { research: "Independent designers" },
      },
    },
    null,
  );
  assert.ok("brainRevision" in imported);
  const merged = (await readGuideBrain(userId, id)).value;
  assert.equal(merged?.research, "Independent designers");
  assert.equal(merged?.useAI, false);
  assert.equal(merged?.styleNotes, legacy.styleNotes);
  const fields = Object.fromEntries(
    guideFields.map((_, i) => [
      i,
      {
        text: "🎨".repeat(i < 28 ? 600 : 150),
        kind: i === 7 || i === 15 ? "observed" : "idea",
      },
    ]),
  );
  assert.equal(Object.keys(fields).length, 32);
  const profile = {
    version: 1,
    fields,
    avatar: { name: "The designer", stage: "ready" },
    product: {
      title: "A guide",
      format: 4,
      outcome: "Your first quote in writing",
    },
  };
  const brain = { account, revision: 0, notes: {}, profile };
  const payload = {
    userId,
    workspaceId: id,
    revision: 0,
    brand: { audienceSummary: fields[4].text },
    brain,
  };
  for (const invalid of [
    { ...profile, version: 2 },
    { ...profile, private: "must not cross" },
    { ...profile, fields: { ...fields, 32: fields[0] } },
    { ...profile, fields: { ...fields, 7: fields[0] } },
  ]) {
    assert.ok(
      "error" in
        (await submit({ ...payload, brain: { ...brain, profile: invalid } })),
    );
  }
  assert.ok("error" in (await submit({ ...payload, brand: undefined })));
  assert.ok("brainRevision" in (await submit(payload)));
  const saved = await read();
  assert.deepEqual(saved.guide, profile);
  assert.equal(saved.previous, null);
  assert.equal(saved.value?.useAI, false);
  assert.equal((await readGuideBrain(userId, id)).guide, null);
  assert.equal((await readGuideBrain(userId, id, randomUUID())).guide, null);
  assert.ok(
    await store.save({ ...saved.value!, styleNotes: "Studio edit" }, 1),
  );
  const newer = {
    ...profile,
    fields: { ...fields, 0: { text: "New identity", kind: "idea" } },
  };
  const update = {
    ...payload,
    revision: 1,
    brain: { ...brain, revision: 2, profile: newer },
  };
  assert.ok(
    "error" in
      (await submit({ ...update, brain: { ...update.brain, revision: 1 } })),
  );
  assert.ok(
    "error" in
      (await submit({
        ...update,
        customer: {
          id: randomUUID(),
          revision: 1,
          name: "Missing",
          answers: {
            ...fromBrand(),
            who: "Freelancer",
            problem: "Pricing",
            desire: "Send a quote",
            language: "How much?",
          },
        },
      })),
  );
  assert.equal((await studio(userId, id).profile()).revision, 1);
  assert.deepEqual((await read()).guide, profile);
  assert.equal((await read()).previous, null);
  assert.ok("brainRevision" in (await submit(update)));
  assert.ok(
    "brainRevision" in
      (await submit({
        ...update,
        revision: 2,
        brain: { ...update.brain, revision: 3 },
      })),
  );
  assert.ok(
    "brainRevision" in
      (await submit({
        ...payload,
        brand: undefined,
        revision: 3,
        brain: { account, revision: 4, notes: { research: "Compare quotes" } },
      })),
  );
  const final = await read();
  assert.deepEqual(final.guide, newer);
  assert.deepEqual(final.previous, profile);
  assert.equal(final.value?.styleNotes, "Studio edit");
  assert.equal(final.value?.research, "Compare quotes");
  assert.equal(final.revision, 5);
});
