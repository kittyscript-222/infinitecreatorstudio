import test from "node:test";
import assert from "node:assert/strict";
import { encodeToPort, writeToDisk } from "../lib/disk-render";

test("slow storage preserves write order, header corrections and encoder buffers", async (t) => {
  const { port1, port2 } = new MessageChannel();
  t.after(() => {
    port1.close();
    port2.close();
  });
  const out = new Uint8Array(5);
  const entered = Promise.withResolvers<void>();
  const unblock = Promise.withResolvers<void>();
  let calls = 0,
    completed = 0;
  writeToDisk(
    port1,
    {
      async write(chunk) {
        calls++;
        entered.resolve();
        await unblock.promise;
        out.set(chunk.data, chunk.position);
      },
    },
    () => completed++,
  );
  const writer = encodeToPort(port2).getWriter();
  const data = Uint8Array.from([0, 0, 3, 4, 5]);
  const first = writer.write({ type: "write", position: 0, data });
  const header = writer.write({
    type: "write",
    position: 0,
    data: Uint8Array.from([1, 2]),
  });
  await entered.promise;
  assert.equal(calls, 1);
  assert.equal(completed, 0);
  assert.equal(data.byteLength, 5);
  unblock.resolve();
  await Promise.all([first, header, writer.close()]);
  assert.equal(completed, 2);
  assert.deepEqual([...out], [1, 2, 3, 4, 5]);
});

test("disk failure rejects the render and stops queued writes", async (t) => {
  const { port1, port2 } = new MessageChannel();
  t.after(() => {
    port1.close();
    port2.close();
  });
  let attempts = 0,
    progress = 0;
  writeToDisk(
    port1,
    {
      async write() {
        attempts++;
        throw Error("quota");
      },
    },
    () => progress++,
  );
  const writer = encodeToPort(port2).getWriter();
  await Promise.all(
    [0, 1].map((position) =>
      assert.rejects(
        writer.write({ type: "write", position, data: new Uint8Array(1) }),
        /free space/,
      ),
    ),
  );
  assert.equal(attempts, 1);
  assert.equal(progress, 0);
});
