import test from "node:test";
import assert from "node:assert/strict";
import { readLimited } from "../lib/body";

test("Bounded request reader preserves bytes and rejects incomplete or excessive uploads", async () => {
  const req = (length?: string) =>
    new Request("http://localhost", {
      method: "POST",
      body: new Uint8Array([0, 255, 1]),
      headers: length === undefined ? {} : { "content-length": length },
    });
  assert.deepEqual(await readLimited(req(), 3), Buffer.from([0, 255, 1]));
  assert.equal(await readLimited(req(), 2), null);
  for (const length of ["2", "4", "-1", "invalid", "8"])
    assert.equal(await readLimited(req(length), 5), null);
  assert.equal(await readLimited(new Request("http://localhost"), 3), null);
});

test("Fragmented uploads stop at the byte limit and release the stream", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(Uint8Array.of(1, 2));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request("http://localhost", {
    method: "POST",
    body,
    duplex: "half",
  } as RequestInit);
  assert.equal(await readLimited(request, 3), null);
  assert.ok(cancelled);
  assert.ok(!body.locked);
  const broken = new ReadableStream({
    start(c) {
      c.error(Error("Disconnected"));
    },
  });
  assert.equal(
    await readLimited(
      new Request("http://localhost", {
        method: "POST",
        body: broken,
        duplex: "half",
      } as RequestInit),
      3,
    ),
    null,
  );
});
