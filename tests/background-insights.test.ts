import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { GET } from "../app/api/cron/insights/route";
import { syncBatch } from "../lib/db/insights";

test("Background Insights refuses previews and invalid jobs and stays idle without enabled Insights", async (t) => {
  const secret = randomBytes(32).toString("hex");
  const config = {
    CRON_SECRET: secret,
    VERCEL_ENV: "production",
    INSTAGRAM_INSIGHTS: "false",
  };
  for (const [key, value] of Object.entries(config)) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
  }
  const run = async (token = "", method = "GET") =>
    GET(
      new Request("https://example.test/api/cron/insights", {
        method,
        headers: { authorization: token },
      }),
    );
  const auth = "Bearer " + secret;
  assert.equal((await run()).status, 401);
  assert.equal((await run("Bearer invalid")).status, 401);
  assert.equal((await run(auth, "HEAD")).status, 401);
  const idle = await run(auth);
  assert.equal(idle.status, 204);
  assert.match(idle.headers.get("cache-control") ?? "", /no-store/);
  process.env.VERCEL_ENV = "preview";
  assert.equal((await run(auth)).status, 401);
  delete process.env.CRON_SECRET;
  process.env.VERCEL_ENV = "production";
  assert.equal((await run("Bearer undefined")).status, 401);
});
test("A failed Instagram account cannot block its peers or leak provider output", async () => {
  const calls: string[] = [];
  const batch = ["a", "b", "c"].map((id) => ({
    actor: "owner",
    workspace: "w",
    account_id: id,
  }));
  const sync = async (_user: string, _workspace: string, id: string) => {
    calls.push(id);
    if (id === "a") throw Error("private test detail");
    return id === "b"
      ? ("wait" as const)
      : ("synced&count=2&skipped=0" as const);
  };
  await assert.rejects(syncBatch(batch, Infinity, sync), {
    message: "One or more Instagram imports failed",
  });
  assert.deepEqual(calls, ["a", "b", "c"]);
  await syncBatch(batch, 0, sync);
  assert.equal(calls.length, 3);
  await syncBatch(batch.slice(1), Infinity, sync);
  assert.equal(calls.length, 5);
});

import { processBatch } from "../lib/db/maintenance";
test("maintenance isolates clients, limits concurrent requests and respects the deadline", async () => {
  let active = 0,
    peak = 0,
    count = 0;
  await assert.rejects(
    processBatch(
      Array.from({ length: 14 }, (_, i) => i),
      async (i) => {
        count++;
        peak = Math.max(peak, ++active);
        await Promise.resolve();
        active--;
        if (i === 1) throw Error("provider details");
      },
    ),
    /^Error: Maintenance items deferred$/,
  );
  assert.equal(peak, 6);
  assert.equal(count, 14);
  await assert.rejects(
    processBatch([1], async () => count++, 0),
    /budget/,
  );
  assert.equal(count, 14);
});
