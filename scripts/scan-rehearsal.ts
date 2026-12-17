import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { cleanUpload, scannerHealthy } from "../lib/scanner";
import { scanRemote, remoteLimit, route } from "../lib/scan-protocol";
import { scanServer } from "../lib/scan-server";

async function main() {
  const dir = await mkdtemp(join(tmpdir(), "studio-scan-"));
  const fixture = Buffer.from(
    "Harmless studio scanner rejection fixture " +
      randomBytes(16).toString("hex"),
  );
  const path = join(dir, "clamd.sock");
  const config = join(dir, "clamd.conf");
  const key = randomBytes(32).toString("hex");
  // A throwaway signature database only. Never touch host scanner settings.
  await writeFile(
    join(dir, "sample.hdb"),
    createHash("md5").update(fixture).digest("hex") +
      ":" +
      fixture.length +
      ":Studio.Rehearsal\n",
  );
  await writeFile(
    config,
    [
      "Foreground yes",
      "LocalSocket " + path,
      "DatabaseDirectory " + dir,
      "TemporaryDirectory " + dir,
      "StreamMaxLength 26M",
      "AlertExceedsMax yes",
      "LogTime yes",
    ].join("\n") + "\n",
  );
  Object.assign(process.env, {
    CLAMD_SOCKET: path,
    STORED_UPLOADS: "socket",
    LOCAL_MAILBOX: "false",
  });
  delete process.env.VERCEL;
  const daemon = spawn(
    process.env.CLAMD_BIN || "clamd",
    ["--config-file", config],
    { stdio: "inherit" },
  );
  let failed = false;
  daemon.on("error", () => {
    failed = true;
  });
  const server = scanServer(key, (bytes) =>
    bytes ? cleanUpload(bytes) : scannerHealthy(),
  );
  try {
    for (let i = 0; i < 80 && !failed && daemon.exitCode === null; i++) {
      await wait(100);
      if (await scannerHealthy()) break;
    }
    assert.ok(!failed && (await scannerHealthy()), "Test scanner unavailable");
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const client = { url: "http://127.0.0.1:" + addr.port + route, key };
    assert.ok(await scanRemote(client));
    assert.ok(await scanRemote(client, Buffer.alloc(remoteLimit, 65)));
    assert.equal(await scanRemote(client, fixture), false);
    const done = once(daemon, "exit");
    daemon.kill("SIGTERM");
    await done;
    assert.equal(await scanRemote(client, Buffer.from("Offline")), false);
    console.log(
      "ClamAV rehearsal passed: signed health, full-size upload, custom rejection and daemon outage",
    );
  } finally {
    server.close();
    if (daemon.pid && daemon.exitCode === null && !daemon.signalCode) {
      const done = once(daemon, "exit");
      daemon.kill();
      await done;
    }
    await rm(dir, { recursive: true, force: true });
  }
}
void main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
