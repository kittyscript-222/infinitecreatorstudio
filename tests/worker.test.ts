import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import {
  schedulerHealthy,
  selected,
  runDue,
  workerStatus,
} from "../lib/db/worker";
import { pool } from "../lib/db/scoped";
test("Scheduler rejects unknown tasks and leases each due job once", async (t) => {
  for (const url of [process.env.DATABASE_URL, process.env.DIRECT_DATABASE_URL])
    assert.equal(new URL(url!).host, "127.0.0.1:55432");
  assert.throws(() => selected(""));
  assert.throws(() => selected("invalid"));
  assert.equal(selected("agents,agents,domains").length, 2);
  const admin = new Client({
    connectionString: process.env.DIRECT_DATABASE_URL,
  });
  await admin.connect();
  const task = { ...selected("agents")[0], name: randomUUID() };
  t.after(async () => {
    await admin.query("delete from worker_schedule where task=$1", [task.name]);
    await admin.end();
    await pool.end();
  });
  let count = 0;
  const run = async () => {
    count++;
  };
  await Promise.all(Array.from({ length: 6 }, () => runDue(task, run)));
  assert.equal(count, 1);
  const reset = () =>
    admin.query("update worker_schedule set due=now() where task=$1", [
      task.name,
    ]);
  await reset();
  await assert.rejects(
    runDue(task, async () => {
      throw Error("Temporary");
    }),
  );
  const status = async () =>
    (await workerStatus()).find((r) => r.task === task.name)!;
  assert.equal((await status()).failures, 1);
  assert.equal(await runDue(task, run), false);
  await reset();
  await runDue(task, run);
  assert.equal((await status()).failures, 0);
  assert.equal(count, 2);
  await reset();
  await assert.rejects(
    runDue(task, async () => {
      await admin.query(
        "update worker_schedule set expires=now()-interval '1 second' where task=$1",
        [task.name],
      );
    }),
    /Worker lease lost/,
  );
  assert.equal((await status()).status, "Lease expired");
  await reset();
  assert.equal(await runDue(task, run), true);
  assert.equal((await status()).status, "Last run succeeded");
});

test("Scheduler health checks only enabled jobs and tolerates transient retries", () => {
  const tasks = selected("agents");
  const check = (status: string, failures = 0) =>
    schedulerHealthy(tasks, [
      { task: "agents", status, failures },
      { task: "mail", status: "Overdue", failures: 4 },
    ]);
  assert.ok(!schedulerHealthy(tasks, []));
  assert.ok(check("Running"));
  assert.ok(check("Last run succeeded"));
  assert.ok(check("Retry pending", 2));
  assert.ok(!check("Retry pending", 3));
  assert.ok(!check("Lease expired"));
  assert.ok(!check("Overdue"));
});
