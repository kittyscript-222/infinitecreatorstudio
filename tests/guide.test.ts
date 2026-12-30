import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { localBenchmark } from "../scripts/local-benchmark";
import { pool, provision } from "../lib/db/scoped";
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
  await root.query(
    "update memberships set role='member' where workspace_id=$1",
    [id],
  );
  assert.ok("error" in (await save({ ...next, revision: 3 })));
  assert.equal((await s.profile()).revision, 3);
});
