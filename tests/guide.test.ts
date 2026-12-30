import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { localBenchmark } from "../scripts/local-benchmark";
import { pool, provision } from "../lib/db/scoped";
import { accountKits } from "../lib/db/kits";
import { guidance } from "../lib/intelligence";
import { intelligence } from "../lib/db/intelligence";
import { studio } from "../lib/db/studio";
import { integrateGuide } from "../lib/db/guide";
import { customerProfiles } from "../lib/db/customers";
import { fromBrand } from "../lib/customers";

test("Guide sends a scoped patch and rolls back both writes on conflict", async (t) => {
  const root = new Client({ connectionString: localBenchmark().admin });
  await root.connect();
  const { id, person } = await provision(randomUUID() + "@example.test");
  t.after(async () => {
    await root.query("delete from workspaces where created_by=$1", [person.id]);
    await root.query("delete from users where id=$1", [person.id]);
    await root.end();
    await pool.end();
  });
  const s = studio(person.id, id),
    customers = customerProfiles(person.id, id);
  const data = {
    workspaceId: id,
    userId: person.id,
    revision: 0,
    brand: { niche: "Food", voiceSummary: "Direct" },
  };
  const save = (v: unknown) => integrateGuide(person.id, id, v);
  const customer = {
    name: "Solo cook",
    revision: 0,
    answers: {
      ...fromBrand(),
      who: "After a late shift",
      problem: "Little time",
      desire: "A quick meal",
      language: "What can I cook?",
    },
  };
  assert.ok("error" in (await save({ ...data, workspaceId: randomUUID() })));
  assert.ok("error" in (await save({ ...data, userId: randomUUID() })));
  assert.ok("error" in (await save({ ...data, brand: { learnEdits: false } })));
  assert.ok(
    "error" in
      (await save({
        ...data,
        customer: {
          ...customer,
          answers: { ...customer.answers, language: "" },
        },
      })),
  );
  assert.equal((await s.profile()).revision, 0);
  const first = await save({ ...data, customer });
  assert.ok("customer" in first && first.customer);
  assert.equal((await customers.list()).length, 1);
  assert.ok("error" in (await save(data)));
  const next = { ...data, brand: { niche: "Cooking" }, revision: 1 };
  assert.ok("error" in (await save({ ...next, customer })));
  assert.ok(
    "error" in
      (await save({
        ...next,
        customer: { ...customer, ...first.customer, revision: 99 },
      })),
  );
  assert.equal((await s.profile()).niche, "Food");
  const second = await save({
    ...next,
    customer: { ...customer, ...first.customer, name: "Weeknight cook" },
  });
  assert.ok("customer" in second);
  assert.equal(second.customer?.id, first.customer.id);
  assert.equal((await customers.list()).length, 1);
  assert.equal((await s.profile()).voiceSummary, "Direct");
  const partial = await save({ ...next, revision: 2 });
  assert.ok("revision" in partial);
  assert.equal(partial.revision, 3);
  const active = "manual:kitchen",
    store = intelligence(person.id, id, active).brain;
  const brain = {
    account: active,
    revision: 0,
    notes: { audience: "Solo cooks", styleNotes: "Be direct" },
  };
  const patch = { ...next, revision: 3, brain };
  assert.ok("error" in (await save(patch))); // wrong active account
  const send = (v: unknown) => integrateGuide(person.id, id, v, active);
  assert.ok(
    "error" in
      (await send({ ...patch, brain: { ...brain, notes: { useAI: true } } })),
  );
  assert.ok(
    "error" in
      (await send({
        ...patch,
        brain: { ...brain, notes: { audience: "A".repeat(501) } },
      })),
  );
  assert.ok(
    "error" in
      (await send({
        ...patch,
        customer: { ...customer, ...first.customer, revision: 88 },
      })),
  );
  assert.equal((await store.read()).value, null);
  assert.equal((await s.profile()).revision, 3);
  const imported = await send(patch);
  assert.ok("brainRevision" in imported && imported.brainRevision === 1);
  assert.equal((await intelligence(person.id, id).brain.read()).value, null);
  const initial = await store.read();
  assert.ok(initial.value);
  assert.equal(initial.value.useAI, false);
  assert.equal(initial.value.styleNotes, "Be direct");
  assert.ok(
    await store.save(
      {
        ...initial.value,
        useAI: true,
        avoid: "Unproven claims",
        goal: "Saves",
        adaptCopy: true,
      },
      1,
    ),
  );
  assert.ok("error" in (await send({ ...patch, revision: 4 })));
  assert.equal((await s.profile()).revision, 4);
  const changed = await send({
    ...patch,
    revision: 4,
    brain: { ...brain, revision: 2, notes: { styleNotes: "Warm" } },
  });
  assert.ok("brainRevision" in changed && changed.brainRevision === 3);
  const latest = await store.read();
  assert.equal(latest.value?.styleNotes, "Warm");
  assert.equal(latest.value?.audience, "Solo cooks");
  assert.equal(latest.value?.useAI, true);
  assert.equal(latest.value?.adaptCopy, true);
  assert.equal(latest.value?.goal, "Saves");
  assert.equal(latest.value?.avoid, "Unproven claims");
  const kit = accountKits(person.id, id, active);
  const design = {
    name: "Spring",
    palette: ["#fffbee", "#311111", "#dd5656"],
    fonts: "Serif" as const,
  };
  const refs = {
    workspaceId: id,
    userId: person.id,
    revision: 5,
    brain: {
      account: active,
      revision: 3,
      notes: {
        research: "Test a numbered opening.",
        researchLinks: [
          { handle: "cook", url: "https://www.instagram.com/p/source/" },
        ],
        guideDesign: design,
      },
      kitRevision: 0,
    },
  };
  assert.ok(
    "error" in
      (await send({
        ...refs,
        brain: {
          ...refs.brain,
          notes: {
            guideDesign: {
              ...design,
              palette: ["#FFFFFF", "#eeeeee", "#111111"],
            },
          },
        },
      })),
  );
  assert.ok(
    "error" in
      (await send({
        ...refs,
        brain: {
          ...refs.brain,
          notes: {
            research: "Test",
            researchLinks: [
              { handle: "cook", url: "https://other.example/p/source/" },
            ],
          },
        },
      })),
  );
  const added = await send(refs);
  assert.ok("kitRevision" in added && added.kitRevision === 1);
  assert.equal((await s.profile()).revision, 5);
  assert.equal((await kit.read()).kit?.design.name, "Spring");
  const savedBrain = (await store.read()).value;
  assert.deepEqual(savedBrain?.guideDesign, design);
  assert.deepEqual(savedBrain?.researchLinks, refs.brain.notes.researchLinks);
  assert.ok(!JSON.stringify(guidance(savedBrain)).includes("instagram.com"));
  assert.equal(
    guidance(savedBrain)?.researchHypotheses,
    "Test a numbered opening.",
  );
  assert.equal(guidance({ ...savedBrain!, useAI: false }), undefined);
  assert.ok(
    await kit.save(
      {
        design: { ...design, systemText: "Test design" },
        reader: "Weekend cooks",
        voice: "Direct",
      },
      1,
    ),
  );
  const update = {
    ...refs,
    brand: { niche: "Winter" },
    brain: {
      ...refs.brain,
      revision: 4,
      notes: { guideDesign: { ...design, name: "Winter" } },
    },
  };
  assert.ok("error" in (await send(update)));
  assert.equal((await store.read()).revision, 4);
  assert.equal((await s.profile()).revision, 5);
  assert.ok(
    "kitRevision" in
      (await send({ ...refs, brain: { ...update.brain, kitRevision: 2 } })),
  );
  assert.equal((await kit.read()).kit?.reader, "Weekend cooks");
  assert.equal((await kit.read()).kit?.voice, "Direct");
  assert.equal((await kit.read()).kit?.design.name, "Winter");
  await root.query(
    "update memberships set role='member' where workspace_id=$1",
    [id],
  );
  assert.ok(
    "error" in
      (await send({ ...patch, revision: 5, brain: { ...brain, revision: 3 } })),
  );
  assert.equal((await s.profile()).revision, 5);
});
