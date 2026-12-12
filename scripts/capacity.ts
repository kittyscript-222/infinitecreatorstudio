import { planning } from "../lib/db/planning";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { Client } from "pg";
import { pool, scopedDb, studios } from "../lib/db/scoped";
import { customers } from "../lib/db/ops";
async function main() {
  const connectionString = process.env.DIRECT_DATABASE_URL!;
  if (
    process.env.LOCAL_MAILBOX !== "true" ||
    new URL(connectionString).host !== "127.0.0.1:55432"
  )
    throw Error("Local database only");
  const client = new Client({ connectionString });
  await client.connect();
  const prefix = randomUUID();
  try {
    await client.query("BEGIN");
    await client.query(
      "insert into users(email,is_platform_admin) select $1::text||i||'@example.test', i=0 from generate_series(0,5000) i",
      [prefix],
    );
    const actor = (
      await client.query("select id from users where email=$1", [
        prefix + "0@example.test",
      ])
    ).rows[0].id;
    await client.query(
      "insert into workspaces(name,slug,created_by) select 'Benchmark',id::text,id from users where email like $1 and not is_platform_admin",
      [prefix + "%"],
    );
    const { rows } = await client.query(
      "insert into memberships(workspace_id,user_id,role) select id,created_by,'owner' from workspaces where name='Benchmark' and created_by in (select id from users where email like $1) returning workspace_id,user_id",
      [prefix + "%"],
    );
    assert.equal(rows.length, 5000);
    await client.query(
      "insert into brand_profiles(workspace_id) select id from workspaces where created_by in (select id from users where email like $1)",
      [prefix + "%"],
    );
    await client.query(
      `insert into content_pieces(workspace_id,kind,intent,title,data)
      select id,'carousel','Grow','Morning pages ' || i,jsonb_build_object('platform','Instagram','caption',repeat('sample ',80))
      from workspaces cross join generate_series(1,10) i
      where created_by in (select id from users where email like $1)`,
      [prefix + "%"],
    );
    await client.query("COMMIT");
    const durations: number[] = [];
    const start = performance.now();
    await Promise.all(
      Array.from({ length: 25 }, async (_, i) => {
        for (let n = i; n < 5000; n += 25) {
          const before = performance.now(),
            { workspace_id: w, user_id: u } = rows[n];
          assert.equal((await studios(u))[0].id, w);
          assert.equal((await scopedDb(u, w).profile()).workspaceId, w);
          const drafts = await planning(u, w).backlog();
          assert.equal(drafts.length, 10);
          assert.equal(drafts[0].platform, "Instagram");
          durations.push(performance.now() - before);
        }
      }),
    );
    durations.sort((a, b) => a - b);
    console.log({
      visits: durations.length,
      seconds: (performance.now() - start) / 1000,
      p95ms: durations[4749],
    });
    const before = performance.now();
    const r = await customers(actor, process.env.ADMIN_HOST!, prefix, 199);
    assert.equal(r.total, 5000);
    assert.equal(r.rows.length, 25);
    console.log({ lastPageMs: performance.now() - before });
  } finally {
    await client.query("ROLLBACK");
    await client.query(
      "delete from audit_log where actor in (select id from users where email like $1)",
      [prefix + "%"],
    );
    await client.query(
      "delete from workspaces where created_by in (select id from users where email like $1)",
      [prefix + "%"],
    );
    await client.query("delete from users where email like $1", [prefix + "%"]);
    await client.end();
    await pool.end();
  }
}
main();
