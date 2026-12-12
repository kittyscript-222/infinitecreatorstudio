import { createHmac, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "pg";
import { POST } from "../app/api/webhooks/instagram/route";
import { provision, pool } from "../lib/db/scoped";
import { social } from "../lib/db/social";

async function main() {
  const connectionString = process.env.DIRECT_DATABASE_URL!;
  for (const url of [connectionString, process.env.DATABASE_URL!])
    if (
      process.env.LOCAL_MAILBOX !== "true" ||
      new URL(url).host !== "127.0.0.1:55432"
    )
      throw Error("Local database only");
  const secret = randomUUID(),
    id = String(Date.now());
  process.env.META_APP_SECRET = secret;
  process.env.INSTAGRAM_INBOX = "true";
  process.env.INSTAGRAM_SEND = "false";
  const root = new Client({ connectionString });
  await root.connect();
  try {
    const a = await provision(randomUUID() + "@example.test");
    try {
      assert.ok(
        await social(a.person.id, a.id).connect({
          account: id,
          handle: "synthetic",
          sealed: "unused",
          expires: new Date(Date.now() + 60000),
        }),
      );
      const durations: number[] = [];
      const start = performance.now();
      async function batch(n: number) {
        await sleep(Math.max(0, start + 1000 * n - performance.now()));
        return Promise.all(
          Array.from({ length: 55 }, async (_, i) => {
            const index = n * 50 + (i % 50);
            const body = JSON.stringify({
              object: "instagram",
              entry: [
                {
                  id,
                  messaging: [
                    {
                      sender: { id: String(1 + (index % 25)) },
                      recipient: { id },
                      timestamp: Date.now(),
                      message: { mid: "test-" + index, text: "Workbook" },
                    },
                  ],
                },
              ],
            });
            const signature =
              "sha256=" +
              createHmac("sha256", secret).update(body).digest("hex");
            const before = performance.now();
            const response = await POST(
              new Request("http://localhost/api/webhooks/instagram", {
                method: "POST",
                body,
                headers: { "x-hub-signature-256": signature },
              }),
            );
            durations.push(performance.now() - before);
            return response.status;
          }),
        );
      }
      const statuses = (
        await Promise.all(Array.from({ length: 10 }, (_, i) => batch(i)))
      ).flat();
      assert.ok(statuses.every((status) => status === 200));
      const {
        rows: [counts],
      } = await root.query(
        "select count(*)::int as messages,count(distinct lead)::int as contacts from inbox_messages where workspace_id=$1",
        [a.id],
      );
      assert.deepEqual(counts, { messages: 500, contacts: 25 });
      durations.sort((a, b) => a - b);
      console.log({
        ...counts,
        requests: durations.length,
        p95ms: durations[Math.ceil(durations.length * 0.95) - 1],
        maxMs: durations.at(-1),
      });
      assert.ok(durations.every((ms) => ms < 5000));
    } finally {
      await root.query("delete from workspaces where id=$1", [a.id]);
      await root.query("delete from users where id=$1", [a.person.id]);
    }
  } finally {
    await root.end();
  }
}
main()
  .catch(() => {
    console.error("Webhook benchmark failed");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
