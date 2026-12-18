import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { pool, provision, scopedDb } from "../lib/db/scoped";
import { sql } from "drizzle-orm";
import {
  applyPartner,
  myPartner,
  partnerStatement,
  managePartner,
  report,
  affiliate,
} from "../lib/commerce/partners";

test("affiliate applications, consent, isolated reporting and admin-only decisions", async (t) => {
  const host = process.env.ADMIN_HOST!;
  for (const url of [process.env.DATABASE_URL, process.env.DIRECT_DATABASE_URL])
    assert.equal(new URL(url!).host, "127.0.0.1:55432");
  const root = new pg.Client({
    connectionString: process.env.DIRECT_DATABASE_URL,
  });
  await root.connect();
  const ids: string[] = [];
  const code = "crew-" + randomUUID().slice(0, 8);
  t.after(async () => {
    await root.query("delete from audit_log where actor=any($1::uuid[])", [
      ids,
    ]);
    await root.query("delete from partners where code=$1", [code]);
    await root.query(
      "delete from workspaces where created_by=any($1::uuid[])",
      [ids],
    );
    await root.query("delete from users where id=any($1::uuid[])", [ids]);
    await root.end();
    await pool.end();
  });
  async function member(verified = true) {
    const result = await provision(
      randomUUID() + "@example.test",
      null,
      verified ? new Date() : null,
    );
    ids.push(result.person.id);
    return result;
  }
  const applicant = await member(),
    admin = await member(),
    buyer = await member(),
    other = await member(false);
  const actor = applicant.person.id,
    operator = admin.person.id;
  await root.query("update users set is_platform_admin=true where id=$1", [
    operator,
  ]);
  const decide = (op: string) =>
    managePartner(operator, host, { op, value: code });
  const click = async () =>
    (
      await root.query("select track_partner($1,$2) ticket", [
        code,
        "a".repeat(64),
      ])
    ).rows[0].ticket;
  assert.equal(await applyPartner(other.person.id, code), false);
  assert.equal(await applyPartner(actor, "---"), false);
  assert.equal(await applyPartner(actor, code), true);
  assert.equal(await applyPartner(actor, code + "2"), false);
  assert.equal(await applyPartner(buyer.person.id, code), false);
  assert.equal((await myPartner(actor))[0].decision, "pending");
  assert.equal(await click(), null);
  await assert.rejects(
    managePartner(actor, host, { op: "approve", value: code }),
  );
  await assert.rejects(
    managePartner(operator, "wrong.example", { op: "approve", value: code }),
  );
  await decide("decline");
  assert.equal(await click(), null);
  await decide("approve");
  const ticket = await click();
  assert.equal(await affiliate(ticket), code);
  assert.equal((await myPartner(actor))[0].clicks, "1");
  const purchase = async (workspace: string, kind = "STUDIO_MONTH") =>
    (
      await root.query(
        "insert into sales(workspace_id,object_id,amount,currency,kind,affiliate) values($1,$2,9903,'usd',$3,$4) returning *",
        [workspace, randomUUID(), kind, code],
      )
    ).rows[0];
  assert.equal((await purchase(applicant.id)).affiliate, null);
  assert.equal((await purchase(buyer.id, "store")).commission, 0);
  const eligible = await purchase(buyer.id);
  assert.equal(eligible.commission, 1981);
  assert.equal((await myPartner(actor))[0].owed, "1981");
  assert.deepEqual(await myPartner(buyer.person.id), []);
  assert.deepEqual(await partnerStatement(buyer.person.id), []);
  const recent = async () =>
    (await partnerStatement(actor)).find((s) => s.period === "30d");
  assert.deepEqual(await recent(), {
    period: "30d",
    currency: "usd",
    sales: "1",
    first_sales: "1",
    paid: "0",
    earned: "1981",
  });
  const buyerDb = scopedDb(buyer.person.id, buyer.id);
  assert.equal(
    (
      await buyerDb.run((tx) =>
        tx.execute(sql`select contact from partners where code=${code}`),
      )
    ).rowCount,
    0,
  );
  assert.equal(
    (
      await buyerDb.run((tx) =>
        tx.execute(sql`update sales set status='paid' where id=${eligible.id}`),
      )
    ).rowCount,
    0,
  );
  await decide("pause");
  assert.equal(await affiliate(ticket), "");
  assert.equal((await purchase(buyer.id)).commission, 0);
  await decide("resume");
  assert.equal(await affiliate(ticket), code);
  await root.query(
    "update partner_clicks set created_at=now()-interval '31 days' where id=$1",
    [ticket],
  );
  assert.equal(await affiliate(ticket), "");
  const voidSale = {
    op: "void",
    value: eligible.id,
    amount: 1981,
    reference: "invalid referral",
  };
  assert.ok(
    "error" in
      (await managePartner(operator, host, { ...voidSale, reference: "" })),
  );
  assert.ok("notice" in (await managePartner(operator, host, voidSale)));
  assert.ok("error" in (await managePartner(operator, host, voidSale)));
  assert.equal(
    (await report(operator, host, { code, status: "void" })).sales[0].status,
    "void",
  );
  assert.equal((await myPartner(actor))[0].owed, "0");
  assert.equal(await recent(), undefined);
  const paid = await purchase(buyer.id);
  await purchase(buyer.id);
  await root.query(
    "update sales set status='paid',paid_amount=commission,settled_at=now() where id=$1",
    [paid.id],
  );
  assert.deepEqual(await recent(), {
    period: "30d",
    currency: "usd",
    sales: "2",
    first_sales: "1",
    paid: "1981",
    earned: "3962",
  });
  await root.query("update sales set disputed=true where id=$1", [paid.id]);
  assert.equal((await recent())?.paid, "1981");
  assert.equal((await recent())?.earned, "1981");
});
