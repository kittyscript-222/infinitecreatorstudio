import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { sql } from "drizzle-orm";
import { pool, provision, scopedDb } from "../lib/db/scoped";
import { feedback, support } from "../lib/db/feedback";
import { submission, guidance } from "../lib/feedback";
import { localBenchmark } from "../scripts/local-benchmark";
const root = new Client({ connectionString: localBenchmark().admin });
const ids: string[] = [];
const title = randomUUID();
async function account() {
  const a = await provision(randomUUID() + "@example.test", null, new Date());
  ids.push(a.person.id);
  return a;
}
before(async () => {
  await root.connect();
});
after(async () => {
  try {
    await root.query("delete from studio_board where title=$1", [title]);
    await root.query(
      "delete from workspaces where created_by=any($1::uuid[])",
      [ids],
    );
    await root.query("delete from users where id=any($1::uuid[])", [ids]);
  } finally {
    await Promise.all([root.end(), pool.end()]);
  }
});
test("feedback stays private even among teammates, only owners can triage and publish", async () => {
  const a = await account(),
    b = await account(),
    admin = await account();
  const host = (process.env.ADMIN_HOST = "ops.localhost");
  await root.query("update users set is_platform_admin=true where id=$1", [
    admin.person.id,
  ]);
  await root.query(
    "insert into memberships(workspace_id,user_id,role) values($1,$2,'admin')",
    [a.id, b.person.id],
  );
  const store = feedback(a.person.id, a.id),
    second = feedback(b.person.id, a.id),
    desk = support(admin.person.id, host);
  const report = submission.parse({
    id: randomUUID(),
    area: "Caption",
    kind: "Bug",
    detail: "Test issue",
    notify: true,
    severity: 3,
    learn: false,
  });
  assert.equal(
    submission.safeParse({
      ...report,
      diagnostics: {
        browser: "Chrome",
        system: "Mac",
        screen: "Desktop",
        errors: [],
        token: "secret",
      },
    }).success,
    false,
  );
  const file = { data: Buffer.from([0, 255, 2]), mime: "image/webp" };
  await store.submit(report, file);
  await store.submit(report);
  assert.equal((await store.read()).mine.length, 1);
  assert.deepEqual((await second.read()).mine, []);
  await second.remove(report.id);
  await scopedDb(b.person.id, a.id).run(async (tx) =>
    assert.equal(
      (
        await tx.execute(
          sql`select id from studio_reports where id=${report.id}`,
        )
      ).rowCount,
      0,
    ),
  );
  assert.throws(() => support(admin.person.id, "studio.localhost").queue(0));
  await assert.rejects(support(b.person.id, host).queue(0), /Access denied/);
  assert.deepEqual(await desk.attachment(report.id), file);
  const row = (await desk.queue(0)).rows.find((r) => r.id === report.id)!;
  const change = { ...row, state: "Resolved", reply: "Fixed" };
  assert.equal((await desk.change(change)).email, a.person.email);
  await assert.rejects(desk.change(change), /changed/);
  assert.equal((await store.read()).mine[0].reply, "Fixed");
  await desk.publish(title, "New idea", "Voting");
  const item = (await second.read()).board.find((b) => b.title === title)!;
  await store.vote(item.id, true);
  await store.vote(item.id, true);
  assert.deepEqual(
    (await second.read()).board.find((b) => b.id === item.id),
    { ...item, votes: 1, voted: false },
  );
  await desk.unpublish(item.id);
  await store.remove(report.id);
  assert.equal(await desk.attachment(report.id), undefined);
  const rating = submission.parse({
    ...report,
    id: randomUUID(),
    kind: "Rating",
    rating: -1,
    reason: "Weak hook",
    learn: true,
  });
  await store.submit(rating);
  assert.deepEqual(await store.preferences(), [guidance["Weak hook"]]);
  assert.deepEqual(await second.preferences(), []);
  await store.remove(rating.id);
  assert.deepEqual(await store.preferences(), []);
});
