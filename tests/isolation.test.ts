import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  db,
  identify,
  pool,
  provision,
  scopedDb,
  redeem,
  studios,
} from "../lib/db/scoped";
import { profiles } from "../lib/db/schema";
import { adapter } from "../lib/auth/adapter";
import { customers } from "../lib/db/ops";
import pg from "pg";
import { eq } from "drizzle-orm";
test("two customers, membership, sessions and operator boundary", async (t) => {
  if (
    process.env.LOCAL_MAILBOX !== "true" ||
    new URL(process.env.DIRECT_DATABASE_URL!).host !== "127.0.0.1:55432"
  )
    throw Error("Run integration tests on the isolated local DB");
  const root = new pg.Client({
    connectionString: process.env.DIRECT_DATABASE_URL,
  });
  await root.connect();
  const ids: string[] = [];
  t.after(async () => {
    await root.query("delete from audit_log where actor=any($1::uuid[])", [
      ids,
    ]);
    await root.query(
      "delete from workspaces where created_by=any($1::uuid[])",
      [ids],
    );
    await root.query("delete from users where id=any($1::uuid[])", [ids]);
    await root.end();
    await pool.end();
  });
  const make = async () => {
    const r = await provision(randomUUID() + "@example.test");
    ids.push(r.person.id);
    return r;
  };
  const a = await make(),
    b = await make(),
    owner = await make();
  const A = scopedDb(a.person.id, a.id),
    B = scopedDb(b.person.id, b.id);
  await t.test(
    "scoped access and RLS independently isolate reads and writes",
    async () => {
      assert.equal((await A.profile()).workspaceId, a.id);
      assert.equal((await B.profile()).workspaceId, b.id);
      await assert.rejects(
        scopedDb(a.person.id, b.id).profile(),
        /Access denied/,
      );
      await db.transaction(async (tx) => {
        await identify(tx, a.person.id, b.id);
        assert.equal((await tx.select().from(profiles)).length, 0);
        assert.equal(
          (
            await tx
              .update(profiles)
              .set({ niche: "blocked" })
              .where(eq(profiles.workspaceId, b.id))
              .returning()
          ).length,
          0,
        );
      });
      assert.equal((await B.profile()).niche, null);
      assert.equal((await db.select().from(profiles)).length, 0);
    },
  );
  await t.test(
    "invitation is email-bound, single use and grants member only",
    async () => {
      const token = await A.invite(b.person.email);
      assert.equal(await redeem(owner.person.id, token), false);
      assert.equal(await redeem(b.person.id, token), true);
      assert.equal(await redeem(b.person.id, token), false);
      assert.equal((await studios(b.person.id)).length, 2);
      await assert.rejects(
        scopedDb(b.person.id, a.id).invite("foo@example.test"),
        /Access denied/,
      );
    },
  );
  await t.test(
    "admin reads require role and host, suspension revokes sessions",
    async () => {
      const host = process.env.ADMIN_HOST!;
      const api = adapter("studio"),
        token = randomUUID();
      await api.createSession!({
        userId: b.person.id,
        sessionToken: token,
        expires: new Date(Date.now() + 360000),
      });
      assert.ok(await api.getSessionAndUser!(token));
      assert.equal(await adapter(host).getSessionAndUser!(token), null);
      await assert.rejects(
        customers(a.person.id, host, "", 0),
        /Access denied/,
      );
      await root.query("update users set is_platform_admin=true where id=$1", [
        owner.person.id,
      ]);
      assert.throws(() => customers(owner.person.id, "other", "", 0));
      await customers(owner.person.id, host, "", 0, {
        id: b.person.id,
        disabled: true,
      });
      assert.equal(await api.getSessionAndUser!(token), null);
      assert.equal(
        (
          await root.query(
            "select count(*)::int from audit_log where actor=$1",
            [owner.person.id],
          )
        ).rows[0].count,
        2,
      );
    },
  );
});
