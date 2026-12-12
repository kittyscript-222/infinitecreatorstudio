import { editorial } from "../lib/db/editorial";
import { social } from "../lib/db/social";
import { planning } from "../lib/db/planning";
import { library } from "../lib/db/images";
import { content } from "../lib/db/content";
import { studio } from "../lib/db/studio";
import { responses } from "../lib/brand";
import { themes } from "../lib/themes";
import { localDraft } from "../lib/ai/local";
import { draftSchema, requestSchema } from "../lib/ai/model";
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
    "drafts, credits, photos, calendar and examples stay scoped",
    async () => {
      const ig = social(a.person.id, a.id),
        igB = social(b.person.id, b.id);
      const nonce = await ig.issue();
      assert.equal(await igB.consume(nonce), false);
      assert.equal(await ig.consume(nonce), true);
      assert.equal(await ig.consume(nonce), false);
      const connection = {
        account: randomUUID(),
        handle: "test",
        sealed: "opaque",
        expires: new Date(Date.now() + 120000),
      };
      assert.equal(await ig.connect(connection), true);
      assert.equal(await igB.connect(connection), false);
      assert.equal(await igB.token(connection.account), undefined);
      await ig.disconnect(connection.account);
      assert.equal(await ig.token(connection.account), undefined);
      const x = content(a.person.id, a.id),
        y = content(b.person.id, b.id);
      const p = await A.profile(),
        s = studio(a.person.id, a.id);
      const answers = {
        answers: { ...responses(p), niche: "Writers" },
        revision: p.revision,
        learnEdits: true,
        aboutEnabled: false,
      };
      assert.equal(await s.save(answers), p.revision + 1);
      assert.equal(await s.save(answers), null);
      const key = randomUUID();
      process.env.STUDIO_TRIAL_CREDITS = "5";
      const reservations = await Promise.all([
        x.reserve(key, "carousel", true),
        x.reserve(key, "carousel", true),
      ]);
      assert.equal(reservations.filter((r) => r.ready).length, 1);
      assert.equal((await x.ledger()).balance, 0);
      assert.ok((await x.reserve(randomUUID(), "carousel", true)).error);
      await Promise.all([x.finish(key), x.finish(key)]);
      assert.equal((await x.ledger()).balance, 5);
      const r = requestSchema.parse({
        key: randomUUID(),
        topic: "Build a writing routine",
        kind: "carousel",
        mode: "Teach",
        platform: "Instagram",
        intent: "Grow",
        ai: false,
        count: 7,
      });
      const d = draftSchema.parse({
        ...r,
        ...localDraft(r, p),
        reader: "Writers",
        source: "test",
        links: [],
        duration: 30,
        style: { ...themes[0], size: 72, alignment: "left" },
      });
      assert.equal(d.lines.length, 7);
      await x.reserve(r.key, r.kind, false);
      const id = await x.finish(r.key, d);
      assert.ok(id);
      assert.equal((await x.reserve(r.key, r.kind, false)).result, id);
      assert.equal(await y.item(id), undefined);
      const cal = planning(a.person.id, a.id),
        other = planning(b.person.id, b.id);
      assert.equal(await other.move(id, 1, null, new Date(), "UTC"), false);
      assert.equal(await cal.move(id, 1, null, new Date(), "UTC"), true);
      assert.equal(await cal.move(id, 1, null, new Date(), "UTC"), false);
      assert.equal(
        (await x.edit(id, 1, { ...d, caption: "A new opening" })).version,
        2,
      );
      assert.equal((await x.item(id)).scheduledFor, null);
      assert.ok((await x.edit(id, 1, d)).error);
      assert.equal((await x.examples()).length, 1);
      assert.equal((await y.examples()).length, 0);
      await x.reset();
      assert.equal((await x.examples()).length, 0);
      const lib = library(a.person.id, a.id),
        otherLib = library(b.person.id, b.id);
      await lib.add("test", "test", Buffer.from("photo"));
      const image = (await lib.list())[0].id;
      assert.equal(await otherLib.read(image), undefined);
      assert.equal((await lib.read(image))?.toString(), "photo");
      const team = editorial(a.person.id, a.id);
      const outsider = editorial(b.person.id, b.id);
      const detail = async () => {
        const row = await team.detail(id);
        assert.ok(row);
        return row;
      };
      const act = async (action: string, note = "") =>
        team.act({
          id,
          action,
          note,
          sequence: (await detail()).piece.sequence,
        });
      assert.equal(await outsider.detail(id), undefined);
      assert.equal((await outsider.search({})).total, 0);
      assert.equal((await team.search({ q: "new opening" })).total, 1);
      assert.equal((await detail()).events.length, 3);
      assert.ok("error" in (await act("approve")));
      assert.deepEqual(await act("submit"), { id });
      assert.ok("error" in (await act("changes")));
      const seq = (await detail()).piece.sequence;
      const decisions = await Promise.all(
        ["changes", "approve"].map((action) =>
          team.act({ id, sequence: seq, action, note: "Feedback" }),
        ),
      );
      assert.equal(decisions.filter((r) => "id" in r).length, 1);
      if ((await detail()).piece.review === "changes") {
        await act("submit");
        await act("approve");
      }
      assert.equal((await detail()).piece.review, "approved");
      await x.edit(id, 2, { ...d, caption: "Updated for review" });
      assert.equal((await detail()).piece.review, "draft");
      await act("comment", "Please review the headline");
      assert.equal(
        (await detail()).events[0].note,
        "Please review the headline",
      );
      const copy = await act("duplicate");
      assert.ok("id" in copy);
      assert.equal((await x.item(copy.id)).version, 1);
      await act("archive");
      assert.equal((await team.search({ state: "archived" })).total, 1);
      await act("restore");
      assert.equal((await x.item(id)).review, "draft");
      await x.edit(id, 3, { ...d, style: { ...d.style, photo: image } });
      assert.deepEqual(await act("submit"), { id });
      assert.deepEqual(await act("approve"), { id });
      await cal.move(id, 4, null, new Date(), "UTC");
      await lib.remove(image);
      assert.equal((await detail()).piece.review, "draft");
      assert.equal((await detail()).piece.scheduledFor, null);
      assert.ok("error" in (await act("submit")));
      await act("archive");
      assert.equal(await x.item(id), undefined);
    },
  );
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
      const member = editorial(b.person.id, a.id);
      const [draft] = (await member.search({})).rows;
      const submit = await member.detail(draft.id);
      assert.ok(submit);
      const request = {
        id: draft.id,
        sequence: submit.piece.sequence,
        action: "submit",
      };
      assert.deepEqual(await member.act(request), { id: draft.id });
      assert.ok(
        "error" in
          (await member.act({
            ...request,
            sequence: request.sequence + 1,
            action: "approve",
          })),
      );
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
