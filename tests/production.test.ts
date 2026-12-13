import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { once } from "node:events";
import { Client } from "pg";
import { reserve } from "../lib/db/limits";
import { pool } from "../lib/db/scoped";
import { databaseAccess } from "../lib/db/runtime";
import { cleanUpload, scannerHealthy } from "../lib/scanner";
import { middleware } from "../middleware";
import { NextRequest } from "next/server";

test("Concurrent login reservations are bounded and runtime role cannot read the limiter table", async (t) => {
  for (const d of [process.env.DATABASE_URL, process.env.DIRECT_DATABASE_URL])
    assert.equal(new URL(d!).host, "127.0.0.1:55432");
  const root = new Client({
    connectionString: process.env.DIRECT_DATABASE_URL,
  });
  await root.connect();
  const key = randomUUID();
  t.after(async () => {
    await root.query("delete from request_buckets where key_hash=$1", [
      key.padEnd(64, "0"),
    ]);
    await root.end();
    await pool.end();
  });
  const access = await databaseAccess();
  assert.ok(access.migrated && access.restricted);
  await assert.rejects(pool.query("select * from request_buckets"), {
    code: "42501",
  });
  const granted = await Promise.all(
    Array.from({ length: 15 }, () => reserve("login", key)),
  );
  assert.equal(granted.filter(Boolean).length, 5);
  const claim = async () =>
    (
      await pool.query("select reserve_request($1,1,60) ok", [
        key.padEnd(64, "0"),
      ])
    ).rows[0].ok;
  assert.ok(await claim());
  assert.equal(await claim(), false);
  await root.query(
    "update request_buckets set expires=now() where key_hash=$1",
    [key.padEnd(64, "0")],
  );
  assert.ok(await claim());
});

test("Scan protocol rejects unknown, interrupted or positive responses", async (t) => {
  const path = "/tmp/" + randomUUID() + ".sock";
  process.env.CLAMD_SOCKET = path;
  assert.equal(await cleanUpload(Buffer.from("a")), false);
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.once("data", (chunk) => {
      if (chunk.toString().startsWith("zPING")) socket.end("PONG\0");
      else if (chunk.toString().startsWith("zINSTREAM")) socket.end(reply);
      else socket.destroy();
    });
  });
  let reply = "stream: OK\0";
  server.listen(path);
  await once(server, "listening");
  t.after(() => {
    server.close();
    delete process.env.CLAMD_SOCKET;
  });
  assert.ok(await scannerHealthy());
  assert.ok(await cleanUpload(Buffer.from("example")));
  for (reply of [
    "stream: OK",
    "stream: test FOUND\0",
    "stream: limit ERROR\0",
    "",
  ])
    assert.equal(await cleanUpload(Buffer.from("example")), false);
  assert.equal(await cleanUpload(Buffer.alloc(25000001)), false);
});

test("Response policy has a fresh nonce and origin-specific access", () => {
  const base = new URL(process.env.APP_URL!);
  const request = (host: string, path: string) =>
    middleware(new NextRequest(new URL(path, base), { headers: { host } }));
  const csp = () =>
    request(base.host, "/").headers.get("content-security-policy")!;
  const policy = csp();
  assert.match(policy, /nonce-/);
  assert.notEqual(policy, csp());
  assert.equal(policy.split(";")[1].includes("unsafe-inline"), false);
  assert.equal(request(base.host, "/ops").status, 404);
  assert.equal(request("example.invalid", "/").status, 421);
});

test("disabled storage blocks files even in local mailbox mode", async (t) => {
  const { storedUploadsDisabled, uploadPolicyReady } =
    await import("../lib/scanner");
  const before = { ...process.env };
  t.after(() => {
    for (const key of ["STORED_UPLOADS", "VERCEL", "LOCAL_MAILBOX"]) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  });
  process.env.LOCAL_MAILBOX = "true";
  process.env.STORED_UPLOADS = "disabled";
  assert.ok(await uploadPolicyReady());
  assert.equal(await cleanUpload(Buffer.from("fixture")), false);
  delete process.env.STORED_UPLOADS;
  process.env.VERCEL = "1";
  assert.ok(storedUploadsDisabled());
  assert.equal(await cleanUpload(Buffer.from("fixture")), false);
});
