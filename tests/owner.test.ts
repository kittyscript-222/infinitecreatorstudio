import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { localBenchmark } from "../scripts/local-benchmark";

test("owner provisioning revokes sessions once, rejects takeover and preserves the audit entry", async () => {
  const { admin } = localBenchmark();
  const schema = "fixture_owner_" + randomBytes(10).toString("hex");
  const db = new Client({ connectionString: admin });
  await db.connect();
  try {
    await db.query(`create schema ${schema}; set search_path to ${schema};
 create table users(id int primary key,email text,email_verified timestamp,disabled bool default false,is_platform_admin bool default false);
 create table sessions(user_id int);
 create table audit_log(actor int, action text);
 insert into users(id,email,email_verified) values(1,'a@example.test',now()),(2,'b@example.test',now()),(3,'c@example.test',null);
 insert into sessions values(1),(2);`);
    const url = new URL(admin);
    url.searchParams.set("options", "-c search_path=" + schema);
    const grant = (name: string) =>
      spawnSync(
        process.execPath,
        ["--import", "tsx", "scripts/owner.ts", name + "@example.test"],
        {
          env: {
            PATH: process.env.PATH,
            NODE_ENV: "test",
            STUDIO_ACCESS: "open",
            DIRECT_DATABASE_URL: url.href,
          },
          timeout: 15000,
          encoding: "utf8",
        },
      ).status;
    assert.equal(grant("c"), 1);
    assert.equal(grant("a"), 0);
    assert.deepEqual((await db.query("select * from sessions")).rows, [
      { user_id: 2 },
    ]);
    await db.query("insert into sessions values(1)");
    assert.equal(grant("a"), 0);
    assert.equal(grant("b"), 1);
    assert.equal((await db.query("select * from sessions")).rowCount, 2);
    assert.deepEqual((await db.query("select * from audit_log")).rows, [
      { actor: 1, action: "owner.grant" },
    ]);
    assert.deepEqual(
      (await db.query("select id from users where is_platform_admin")).rows,
      [{ id: 1 }],
    );
  } finally {
    await db.query(`drop schema if exists ${schema} cascade`);
    await db.end();
  }
});
