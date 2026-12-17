import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { request } from "node:http";
import { scanServer } from "../lib/scan-server";
import {
  digest,
  remoteLimit,
  route,
  scanRemote,
  sign,
  skew,
} from "../lib/scan-protocol";
import {
  cleanUpload,
  reelUploadLimit,
  storedUploadsDisabled,
  uploadPolicyReady,
} from "../lib/scanner";

const key = randomBytes(32).toString("hex");
const client = { url: "https://scan.example.test" + route, key };

test("scanner approves only a signed response for these bytes and a fresh ticket", async () => {
  let proof = "";
  const data = Buffer.from("example");
  const mock: typeof fetch = async (url, init) => {
    assert.equal(url, client.url);
    assert.equal(init?.redirect, "error");
    assert.deepEqual(init?.body, new Uint8Array(data));
    const headers = new Headers(init?.headers);
    const ticket = headers.get("x-scan-ticket")!;
    assert.ok(ticket.endsWith("." + data.length + "." + digest(data)));
    assert.equal(headers.get("x-scan-signature"), sign(key, "request", ticket));
    proof = sign(key, "clean", ticket);
    return new Response(null, {
      status: 204,
      headers: { "x-scan-proof": proof },
    });
  };
  assert.ok(await scanRemote(client, data, mock));
  for (const headers of [
    new Headers(),
    new Headers({ "x-scan-proof": proof }),
  ]) {
    assert.equal(
      await scanRemote(
        client,
        data,
        async () => new Response(null, { status: 204, headers }),
      ),
      false,
    );
  }
  for (const invalid of [Buffer.alloc(0), Buffer.alloc(remoteLimit + 1)]) {
    assert.equal(
      await scanRemote(client, invalid, async () =>
        assert.fail("unexpected request"),
      ),
      false,
    );
  }
});

test("bridge verifies tickets before inspection and never signs a rejection", async (t) => {
  const inspected: Buffer[] = [];
  const server = scanServer(key, async (bytes) => {
    if (!bytes) return true;
    inspected.push(bytes);
    return bytes.toString() === "clean";
  });
  server.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;
  const bytes = Buffer.from("clean");
  const issue = (stamp = Date.now(), body = bytes) =>
    [stamp, randomBytes(16).toString("hex"), body.length, digest(body)].join(
      ".",
    );
  function submit(ticket: string, body = bytes, secret = key) {
    return new Promise<{ status: number | undefined; proof: unknown }>(
      (resolve, reject) => {
        const req = request(
          {
            method: "POST",
            host: "127.0.0.1",
            port,
            path: route,
            headers: {
              "x-scan-ticket": ticket,
              "x-scan-signature": sign(secret, "request", ticket),
              "content-length": body.length,
              "content-type": "application/octet-stream",
            },
          },
          (res) => {
            res.resume();
            resolve({
              status: res.statusCode,
              proof: res.headers["x-scan-proof"],
            });
          },
        );
        req.on("error", reject);
        req.end(body);
      },
    );
  }
  assert.equal((await submit(issue(), bytes, "wrong")).status, 401);
  for (const delta of [-skew - 1000, skew + 10000]) {
    assert.equal((await submit(issue(Date.now() + delta))).status, 401);
  }
  assert.equal((await submit(issue(), Buffer.from("other"))).status, 400);
  assert.equal((await submit(issue(), Buffer.from("shorter"))).status, 400);
  assert.equal(inspected.length, 0);
  const ticket = issue();
  assert.deepEqual(await submit(ticket), {
    status: 204,
    proof: sign(key, "clean", ticket),
  });
  assert.deepEqual(await submit(ticket), { status: 409, proof: undefined });
  const rejected = Buffer.from("reject");
  assert.deepEqual(await submit(issue(Date.now(), rejected), rejected), {
    status: 503,
    proof: undefined,
  });
  assert.deepEqual(inspected, [bytes, rejected]);
});

test("remote mode never falls back to local mailbox or a socket", async (t) => {
  const saved = process.env;
  t.after(() => {
    process.env = saved;
  });
  process.env = {
    ...saved,
    LOCAL_MAILBOX: "true",
    STORED_UPLOADS: "remote",
    VERCEL: "1",
    SCANNER_SECRET: key,
    SCANNER_ORIGIN: "https://scan.example.test",
  };
  assert.equal(storedUploadsDisabled(), false);
  assert.equal(reelUploadLimit(), remoteLimit);
  assert.equal(
    await cleanUpload(Buffer.from("blocked by test network policy")),
    false,
  );
  process.env.SCANNER_ORIGIN = "http://scan.example.test";
  assert.ok(storedUploadsDisabled());
  assert.equal(await uploadPolicyReady(), false);
  assert.equal(await cleanUpload(Buffer.from("blocked")), false);
});
