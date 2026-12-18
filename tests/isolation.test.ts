import { dnaSchema } from "../lib/creative-dna";
import { standard } from "../lib/writing-rules";
import { quality } from "../lib/db/quality";
import { topicalExamples } from "../lib/radar-topics";
import { intelligence } from "../lib/db/intelligence";
import { customerProfiles } from "../lib/db/customers";
import { fromBrand } from "../lib/customers";
import { accountKits } from "../lib/db/kits";
import { ideaBank } from "../lib/db/idea-bank";
import { campaigns } from "../lib/db/creator-plans";
import { syncInsights, renew } from "../lib/db/health";
import { seal, openToken } from "../lib/instagram";
import {
  POST as erase,
  GET as receipt,
} from "../app/api/meta/data-deletion/route";
import { createHmac } from "node:crypto";
import { digest } from "../lib/db/scoped";
import { queue, due } from "../lib/db/releases";
import { inbox, audience } from "../lib/db/inbox";
import { ingest, parseEvents } from "../lib/inbound";
import { offers, pieces } from "../lib/db/schema";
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
  await t.test(
    "Customer profiles isolate workspaces, reject stale edits and restore archived readers",
    async () => {
      const own = customerProfiles(a.person.id, a.id),
        other = customerProfiles(b.person.id, b.id);
      const input = {
        name: "Workshop hosts",
        revision: 0,
        answers: {
          ...fromBrand(),
          who: "Workshop hosts",
          problem: "Stuck",
          desire: "More time",
          language: "Just one hour",
        },
      };
      const row = await own.save(input);
      assert.ok(row);
      assert.equal(await other.get(row.id), undefined);
      await assert.rejects(customerProfiles(b.person.id, a.id).save(input));
      await assert.rejects(own.save({ ...input, name: "WORKSHOP HOSTS" }));
      const updated = await own.save({ ...row, name: "First-time hosts" });
      assert.ok(updated);
      assert.equal(await own.save(row), null);
      assert.equal(await own.archive(row.id, row.revision, true), "changed");
      assert.equal(await own.archive(row.id, updated.revision, true), "done");
      assert.equal(await own.get(row.id), undefined);
      assert.equal(
        await own.archive(row.id, updated.revision + 1, false),
        "done",
      );
      assert.equal((await own.get(row.id))?.name, "First-time hosts");
    },
  );
  await t.test(
    "Director uses real calendar timestamps and only the active account's plans",
    async () => {
      const w = await make();
      const when = new Date(Date.now() + 86400000);
      await root.query(
        `insert into content_pieces(workspace_id,kind,intent,title,data,scheduled_for)
       values ($1,'carousel','Grow','Garden tips','{"brandId":"manual:first"}',$2),
              ($1,'reel','Brand','Second account','{"brandId":"manual:other"}',$2)`,
        [w.id, when],
      );
      const { items } = await intelligence(
        w.person.id,
        w.id,
        "manual:first",
      ).activity();
      assert.equal(items.length, 1);
      assert.equal(items[0].title, "Garden tips");
      assert.deepEqual(items[0].scheduled, when);
      assert.deepEqual(
        (await intelligence(w.person.id, w.id).activity()).items,
        [],
      );
    },
  );
  await t.test(
    "Forecasts stay in one profile and reject concurrent updates",
    async () => {
      const store = intelligence(a.person.id, a.id, "manual:first").forecastLog;
      const entry = {
        piece: randomUUID(),
        opening: "b".repeat(64),
        at: new Date().toISOString(),
        network: "Instagram",
        format: "Reel",
        window: "early",
        reach: 155,
        rates: { Engagement: 27, Shares: 4, Saves: 4, Comments: 1 },
      };
      assert.ok(await store.save([entry], 0));
      assert.equal(await store.save([], 0), false);
      assert.deepEqual((await store.read()).value, [entry]);
      assert.equal(
        (
          await intelligence(
            a.person.id,
            a.id,
            "manual:second",
          ).forecastLog.read()
        ).value,
        null,
      );
      assert.equal(
        (
          await intelligence(
            b.person.id,
            b.id,
            "manual:first",
          ).forecastLog.read()
        ).value,
        null,
      );
      await assert.rejects(
        intelligence(b.person.id, a.id, "manual:first").forecastLog.read(),
      );
      assert.ok(await store.save([], 1));
    },
  );
  await t.test(
    "Director choices stay in one profile and reject concurrent updates",
    async () => {
      const db = intelligence(a.person.id, a.id, "manual:first");
      const value = [
        { key: "a".repeat(64), date: "2026-04-14", action: "keep" as const },
      ];
      assert.ok(await db.decisions.save(value, 0));
      assert.equal(await db.decisions.save([], 0), false);
      assert.deepEqual((await db.decisions.read()).value, value);
      assert.equal(
        (
          await intelligence(
            a.person.id,
            a.id,
            "manual:second",
          ).decisions.read()
        ).value,
        null,
      );
      assert.equal(
        (await intelligence(b.person.id, b.id, "manual:first").decisions.read())
          .value,
        null,
      );
      await assert.rejects(
        intelligence(b.person.id, a.id, "manual:first").activity(),
      );
      assert.deepEqual((await db.activity()).items, []);
    },
  );
  await t.test(
    "Brand Brain isolates profiles, protects workspace access and rejects stale revisions",
    async () => {
      assert.deepEqual(
        await intelligence(a.person.id, a.id, "manual:first").openings(),
        [],
      );
      const files = intelligence(a.person.id, a.id, "manual:first").files;
      const note = {
        id: randomUUID(),
        title: "Source",
        category: "FAQ" as const,
        enabled: true,
        text: "One sample paragraph for this profile.",
      };
      assert.equal(await files.save([note], 0), true);
      assert.equal(await files.save([], 0), false);
      assert.deepEqual((await files.read()).value, [note]);
      assert.equal(
        (await intelligence(a.person.id, a.id, "manual:second").files.read())
          .value,
        null,
      );
      assert.equal(
        (await intelligence(b.person.id, b.id, "manual:first").files.read())
          .value,
        null,
      );
      await assert.rejects(
        intelligence(b.person.id, a.id, "manual:first").files.read(),
      );
      assert.equal(await files.save([], 1), true);
      const training = intelligence(a.person.id, a.id, "manual:first").dna;
      const entry = dnaSchema.parse({
        enabled: true,
        rejects: [
          { kind: "reel", opening: "My private hook", reason: "voice" },
        ],
      });
      assert.ok(await training.save(entry, 0));
      assert.equal(await training.save(entry, 0), false);
      assert.deepEqual((await training.read()).value, entry);
      assert.equal(
        (await intelligence(a.person.id, a.id, "manual:second").dna.read())
          .value,
        null,
      );
      assert.equal(
        (await intelligence(b.person.id, b.id, "manual:first").dna.read())
          .value,
        null,
      );
      await assert.rejects(
        intelligence(b.person.id, a.id, "manual:first").dna.read(),
      );
      assert.ok(await training.save(dnaSchema.parse({}), 1));
      const db = intelligence(a.person.id, a.id, "manual:first").brain;
      const value = {
        goal: "Engagement" as const,
        audience: "Hosts",
        language: "",
        beliefs: "",
        avoid: "",
        stories: "",
        objections: "",
        useAI: false,
      };
      assert.ok(await db.save(value, 0));
      assert.equal(await db.save(value, 0), false);
      assert.deepEqual((await db.read()).value, value);
      assert.equal(
        (await intelligence(a.person.id, a.id, "manual:second").brain.read())
          .value,
        null,
      );
      assert.equal(
        (await intelligence(b.person.id, b.id, "manual:first").brain.read())
          .value,
        null,
      );
      await assert.rejects(
        intelligence(b.person.id, a.id, "manual:first").brain.read(),
      );
    },
  );
  await t.test(
    "Post outcomes follow their post across views without overwriting other reports",
    async () => {
      const post = "a1c31991-3d02-4ae7-b5e1-3b3459e00278";
      const own = intelligence(a.person.id, a.id, "manual:first");
      const data = { [post]: { leads: 3, bookings: 1, external: 9.5 } };
      assert.ok(await own.outcome(post).save(data, 0));
      const all = intelligence(a.person.id, a.id);
      assert.deepEqual((await all.outcomesFor([post])).value, data);
      assert.equal(await all.outcome(post).save({}, 0), false);
      assert.deepEqual(
        (await intelligence(b.person.id, b.id).outcomesFor([post])).value,
        {},
      );
      assert.ok(await all.outcome(post).save({}, 1));
      assert.equal((await own.outcomesFor([post])).revisions.get(post), 2);
    },
  );
  await t.test(
    "Account kits stay in their profile and workspace and reject stale writes",
    async () => {
      const first = accountKits(a.person.id, a.id, "manual:first");
      const kit = {
        design: themes[0],
        voice: "Use simple examples.",
        reader: "Beginners",
      };
      assert.equal(await first.save(kit, 0), 1);
      assert.equal(await first.save(kit, 0), null);
      assert.deepEqual((await first.read()).kit, kit);
      assert.equal(
        (await accountKits(a.person.id, a.id, "manual:second").read()).kit,
        null,
      );
      assert.equal(
        (await accountKits(b.person.id, b.id, "manual:first").read()).kit,
        null,
      );
      await assert.rejects(
        accountKits(b.person.id, a.id, "manual:first").save(null, 1),
      );
      assert.equal(await first.save(null, 1), 2);
      assert.equal((await first.read()).kit, null);
      assert.equal(await first.save(kit, 1), null);
    },
  );
  const A = scopedDb(a.person.id, a.id),
    B = scopedDb(b.person.id, b.id);
  await t.test(
    "Radar resolves topical examples against the current profile",
    async () => {
      const w = await make();
      const bank = ideaBank(w.person.id, w.id, "one");
      const f = topicalExamples()[0];
      await bank.save(f.id, 1);
      assert.equal(
        (await bank.feed(undefined, 1)).rows[0].data.lines[0],
        f.hooks[1],
      );
      await assert.rejects(bank.save(topicalExamples(["New pillar"])[0].id, 0));
    },
  );
  await t.test(
    "Radar saves are idempotent and scoped to the account and workspace",
    async () => {
      const w = await make();
      const bank = ideaBank(w.person.id, w.id, "one");
      const [one, two] = await Promise.all([
        bank.save("reset", 1),
        bank.save("reset", 1),
      ]);
      assert.equal(one, two);
      assert.equal(await bank.label(one, "Spring", 0), true);
      assert.equal(await bank.label(one, "Conflict", 0), false);
      assert.equal(
        (await bank.feed(undefined, 1, { group: "Spring" })).total,
        1,
      );
      assert.deepEqual(
        (await ideaBank(w.person.id, w.id, "two").feed(undefined, 1)).groups,
        [],
      );
      assert.equal(
        await ideaBank(b.person.id, b.id, "one").label(one, "Other", 1),
        false,
      );
      assert.equal(await bank.label(one, "", 1), true);
      assert.deepEqual(await bank.keys(), ["reset:1"]);
      assert.deepEqual(await ideaBank(w.person.id, w.id).keys(), []);
      assert.deepEqual(await ideaBank(w.person.id, w.id, "two").keys(), []);
      assert.deepEqual(await ideaBank(b.person.id, b.id, "one").keys(), []);
      assert.equal((await bank.feed("Grow", 1)).rows.length, 1);
      assert.equal((await bank.feed("Sell", 1)).rows.length, 0);
      await assert.rejects(bank.save(one, 0));
      const example = (await bank.feed("Grow", 1)).rows[0].data;
      const data = {
        ...example,
        radarKey: undefined,
        topic: "Budget 100% ready",
        platform: "Instagram" as const,
      };
      await scopedDb(w.person.id, w.id).run((tx) =>
        tx.insert(pieces).values({
          workspaceId: w.id,
          kind: "idea",
          intent: data.intent,
          title: data.lines[0],
          data,
        }),
      );
      assert.equal(await bank.count(), 2);
      assert.equal(
        (await bank.feed(undefined, 1, { origin: "radar" })).total,
        1,
      );
      assert.equal(
        (
          await bank.feed("Grow", 1, {
            origin: "studio",
            channel: "Instagram",
            q: "BUDGET 100%",
          })
        ).total,
        1,
      );
      assert.equal((await bank.feed(undefined, 1, { q: "Budget%" })).total, 0);
      assert.equal(
        (
          await ideaBank(w.person.id, w.id, "two").feed(undefined, 1, {
            origin: "studio",
          })
        ).total,
        0,
      );
      assert.deepEqual(await bank.keys(), ["reset:1"]);
    },
  );
  await t.test(
    "private campaigns reject stale edits and cross-brand access",
    async () => {
      const first = campaigns(a.person.id, a.id, "one"),
        second = campaigns(a.person.id, a.id, "two");
      const item = {
        id: randomUUID(),
        name: "Launch",
        goal: "Bookings",
        plan: { topic: "Video", voice: "", offer: "", cards: [] },
      };
      assert.equal(await first.save(item), 1);
      assert.deepEqual(await second.list(), []);
      assert.deepEqual(await campaigns(b.person.id, b.id, "one").list(), []);
      assert.equal(await second.remove({ ...item, revision: 1 }), false);
      const edits = await Promise.all([
        first.save({ ...item, revision: 1 }),
        first.save({ ...item, revision: 1 }),
      ]);
      assert.equal(edits.filter((n) => n === 2).length, 1);
      assert.equal(await first.remove({ ...item, revision: 1 }), false);
      assert.equal(await first.remove({ ...item, revision: 2 }), true);
    },
  );
  await t.test(
    "repeat insight sync, token rotation and verified account erasure",
    async (t) => {
      const account = String(Date.now()),
        key = Buffer.alloc(32, 9);
      const settings = {
        APP_URL: "https://example.test",
        META_GRAPH_VERSION: "v23.0",
        META_APP_ID: "123",
        META_APP_SECRET: "test-secret",
        INSTAGRAM_REDIRECT_URI: "https://example.test/api/instagram/callback",
        TOKEN_ENCRYPTION_KEY: key.toString("base64"),
        INSTAGRAM_INSIGHTS: "true",
      };
      for (const [name, value] of Object.entries(settings)) {
        const original = process.env[name];
        process.env[name] = value;
        t.after(() => {
          if (original === undefined) delete process.env[name];
          else process.env[name] = original;
        });
      }
      const ig = social(a.person.id, a.id),
        scope = a.id + ":" + account;
      const connection = {
        account,
        handle: "example",
        sealed: seal("mock", key, scope),
        expires: new Date(Date.now() + 86400000),
      };
      assert.ok(await ig.connect(connection));
      let likes = 1;
      const sync = () =>
        syncInsights(a.person.id, a.id, account, async () =>
          Response.json({
            data: [
              {
                id: "1",
                media_type: "IMAGE",
                timestamp: new Date().toISOString(),
                like_count: likes,
                comments_count: 1,
                insights: {
                  data: ["saved", "shares", "reach"].map((name) => ({
                    name,
                    values: [{ value: 10 }],
                  })),
                },
              },
              {
                id: "2",
                media_type: "IMAGE",
                caption: "Waiting for reach",
                timestamp: new Date().toISOString(),
                like_count: 3,
              },
            ],
          }),
        );
      assert.equal(await sync(), "synced&count=1&skipped=1");
      assert.ok((await ig.list())[0].insightsAt);
      assert.equal((await ig.pendingPosts())[0].title, "Waiting for reach");
      assert.equal((await social(b.person.id, b.id).pendingPosts()).length, 0);
      assert.equal(await sync(), "wait");
      await root.query(
        "update instagram_accounts set sync=null,refreshed=now()-interval '2 days' where account=$1",
        [account],
      );
      likes = 3;
      assert.equal(await sync(), "synced&count=1&skipped=1");
      const stats = () => planning(a.person.id, a.id).stats();
      const conn = (await ig.list())[0];
      await planning(a.person.id, a.id).importPosts(
        [
          {
            title: "Same post in CSV",
            postId: "1",
            format: "Photo",
            platform: "Instagram",
            reach: 99,
            likes: 90,
            saves: 0,
            comments: 0,
            shares: 0,
            published: "2026-01-01T00:00:00.000Z",
          },
        ],
        conn.id,
      );
      assert.equal(
        (await planning(a.person.id, a.id).stats(conn.id)).length,
        1,
      );
      assert.deepEqual(
        (await stats()).map((r) => r.likes),
        [3],
      );
      assert.equal((await planning(b.person.id, b.id).stats()).length, 0);
      await root.query(
        "update instagram_accounts set sync=null where account=$1",
        [account],
      );
      assert.equal(
        await syncInsights(a.person.id, a.id, account, async () =>
          Response.json(
            { error: { code: 190, message: "private" } },
            { status: 400 },
          ),
        ),
        "failed",
      );
      assert.equal((await ig.list())[0].insightsIssue, "access");
      assert.equal((await stats())[0].likes, 3);
      assert.equal((await ig.pendingPosts())[0].title, "Waiting for reach");
      await root.query(
        "update instagram_accounts set sync=null where account=$1",
        [account],
      );
      await sync();
      assert.equal((await ig.list())[0].insightsIssue, null);
      assert.equal((await ig.pendingPosts())[0].format, "Photo");
      const analytics = planning(a.person.id, a.id);
      const fill = {
        type: "complete",
        connection: conn.id,
        external: "ig:2",
        format: "Photo",
        counts: { reach: 100, likes: 3, comments: 2, saves: 4, shares: 0 },
      } as const;
      assert.equal(await planning(b.person.id, b.id).measure(fill), false);
      assert.equal(await analytics.measure(fill, b.id), false);
      assert.equal(
        await analytics.measure(
          { ...fill, counts: { ...fill.counts, likes: 4 } },
          conn.id,
        ),
        false,
      );
      assert.deepEqual(
        (
          await Promise.all([analytics.measure(fill), analytics.measure(fill)])
        ).sort(),
        [false, true],
      );
      const added = (await stats()).find((r) => r.external === "ig:2")!;
      assert.equal(added.supplemented, true);
      const edit = {
        type: "edit",
        id: added.id,
        revision: added.revision,
        counts: { ...fill.counts, saves: 10 },
      } as const;
      assert.equal(await analytics.measure(edit, b.id), false);
      assert.equal(await analytics.measure(edit, conn.id), true);
      assert.equal(await analytics.measure(edit, conn.id), false);
      const changes = async () =>
        (await analytics.changes([added.id], conn.id))[0];
      assert.deepEqual(
        (await changes()).history.map((p) => p.saves),
        [4],
      );
      assert.deepEqual(
        await planning(b.person.id, b.id).changes([added.id]),
        [],
      );
      for (let saves = 10; saves <= 41; saves++) {
        assert.ok(
          await analytics.measure({
            ...edit,
            revision: (await changes()).revision,
            counts: { ...edit.counts, saves },
          }),
        );
        if (saves === 10) assert.equal((await changes()).history.length, 1);
      }
      assert.deepEqual(
        (await changes()).history.map((p) => p.saves),
        Array.from({ length: 30 }, (_, i) => 40 - i),
      );
      await root.query(
        "update instagram_accounts set sync=null where account=$1",
        [account],
      );
      assert.match(
        await syncInsights(a.person.id, a.id, account, async () =>
          Response.json({
            data: [
              {
                id: "2",
                media_type: "IMAGE",
                timestamp: added.published.toISOString(),
                like_count: 7,
                comments_count: 3,
                insights: {
                  data: ["reach", "saved", "shares"].map((name) => ({
                    name,
                    values: [{ value: 14 }],
                  })),
                },
              },
            ],
          }),
        ),
        /^synced&count=1/,
      );
      const recovered = (await stats()).filter((r) => r.external === "ig:2");
      assert.equal(recovered.length, 1);
      assert.equal(recovered[0].id, added.id);
      assert.equal(recovered[0].supplemented, false);
      assert.equal(recovered[0].likes, 7);
      assert.equal((await changes()).history[0].saves, 41);
      assert.equal(await analytics.measure(fill), false);
      assert.equal(
        await analytics.measure({ ...edit, revision: recovered[0].revision }),
        false,
      );
      const refresh = () =>
        renew(a.person.id, a.id, account, async () =>
          Response.json({ access_token: "next", expires_in: 5184000 }),
        );
      assert.ok(await refresh());
      assert.equal(await refresh(), false);
      assert.equal(openToken((await ig.token(account))!, key, scope), "next");
      const encoded = Buffer.from(
        JSON.stringify({
          user_id: account,
          algorithm: "HMAC-SHA256",
          issued_at: Math.floor(Date.now() / 1000),
        }),
      ).toString("base64url");
      const signature = createHmac("sha256", settings.META_APP_SECRET)
        .update(encoded)
        .digest("base64url");
      const request = (sig: string) =>
        erase(
          new Request(settings.APP_URL, {
            method: "POST",
            body: new URLSearchParams({ signed_request: sig + "." + encoded }),
          }),
        );
      assert.equal((await request("a".repeat(43))).status, 403);
      assert.ok(await ig.token(account));
      const response = await request(signature);
      assert.equal(response.status, 200);
      const { url, confirmation_code } = await response.json();
      assert.equal((await receipt(new Request(url))).status, 200);
      assert.equal((await stats()).length, 0);
      assert.equal(await ig.token(account), undefined);
      assert.ok(await ig.connect(connection));
      assert.equal((await request(signature)).status, 200);
      assert.ok(await ig.token(account));
      await ig.disconnect(account);
      await root.query("delete from deletion_receipts where receipt=$1", [
        digest(confirmation_code),
      ]);
    },
  );
  await t.test(
    "signed ingress, isolated replies, consent and opt outs",
    async () => {
      const account = String(Date.now());
      const ig = social(a.person.id, a.id);
      assert.ok(
        await ig.connect({
          account,
          handle: "test",
          sealed: "opaque",
          expires: new Date(Date.now() + 60000),
        }),
      );
      const store = inbox(a.person.id, a.id),
        other = inbox(b.person.id, b.id);
      const [o] = await A.run((tx) =>
        tx
          .insert(offers)
          .values({
            workspaceId: a.id,
            name: "Workbook",
            currency: "USD",
            price: 1299,
            details: "Download",
            keyword: "PLAN",
            goal: "Sell offer",
            instructions: "Ask first",
          })
          .returning(),
      );
      const send = (text: string, mid: string) =>
        ingest(
          parseEvents({
            object: "instagram",
            entry: [
              {
                id: account,
                messaging: [
                  {
                    sender: { id: "777" },
                    recipient: { id: account },
                    timestamp: Date.now(),
                    message: { mid, text },
                  },
                ],
              },
            ],
          }),
        );
      await Promise.all([send("plan", "1"), send("plan", "1")]);
      const [lead] = await store.list();
      assert.ok(lead);
      assert.equal((await store.detail(lead.id))?.thread.length, 1);
      assert.equal(await other.detail(lead.id), undefined);
      assert.deepEqual(
        (await store.list(undefined, "", 0, 25, "DM")).map((l) => l.id),
        [lead.id],
      );
      assert.deepEqual(await store.list(undefined, "", 0, 25, "Comment"), []);
      assert.deepEqual(await other.list(undefined, "", 0, 25, "DM"), []);
      assert.deepEqual(
        await inbox(a.person.id, a.id, randomUUID()).list(
          undefined,
          "",
          0,
          25,
          "DM",
        ),
        [],
      );
      const receipts = await ig.lastDeliveries(lead.connection);
      assert.equal(receipts.length, 1);
      assert.equal(receipts[0].channel, "DM");
      assert.ok(receipts[0].received instanceof Date);
      assert.equal(receipts[0].connection, lead.connection);
      assert.deepEqual(
        await social(b.person.id, b.id).lastDeliveries(lead.connection),
        [],
      );
      assert.deepEqual(await ig.lastDeliveries(randomUUID()), []);
      assert.equal(await ig.token(account, randomUUID()), undefined);
      await send("STOP", "2");
      await send("plan", "3");
      assert.ok((await store.detail(lead.id))?.lead.blocked);
      assert.ok(
        await store.configure(
          { enabled: true, opens: 0, closes: 24, zone: "UTC", cap: 1 },
          0,
        ),
      );
      assert.equal(
        await store.configure(
          { enabled: true, opens: 0, closes: 24, zone: "UTC", cap: 1 },
          0,
        ),
        false,
      );
      const key = await store.practice({
        handle: "test",
        channel: "Comment",
        body: "Plan please",
      });
      assert.ok(key);
      assert.deepEqual(
        (await ig.lastDeliveries()).map((d) => d.channel),
        ["DM"],
      );
      assert.deepEqual(await store.list(undefined, "", 0, 25, "Comment"), []);
      const item = await store.detail(key);
      assert.ok(item?.incoming);
      const incoming = item.incoming;
      const attempt = () =>
        store.reply(
          key,
          1,
          incoming.id,
          1,
          o.id + ":" + o.updatedAt.toISOString(),
          "Thanks for asking.",
        );
      assert.deepEqual((await Promise.all([attempt(), attempt()])).sort(), [
        "simulated",
        "stale",
      ]);
      assert.equal((await store.detail(key))?.lead.stage, "Handoff");
      const list = audience(a.person.id, a.id),
        address = {
          email: "person@example.test",
          name: "Alex",
          source: "Written permission",
        };
      assert.equal(await list.add(address), false);
      assert.equal(await list.add({ ...address, consent: "on" }), true);
      const [entry] = await list.list("");
      assert.equal((await audience(b.person.id, b.id).list("")).length, 0);
      await list.unsubscribe(entry.id);
      assert.equal(await list.add({ ...address, consent: "on" }), false);
      assert.equal((await list.list(""))[0].status, "Unsubscribed");
      await ig.disconnect(account);
      assert.equal(await store.detail(lead.id), undefined);
      assert.equal((await store.list("Handoff", "TEST", 0, 1))[0]?.id, key);
      assert.equal((await store.list("Handoff", "TEST", 1, 1)).length, 0);
      assert.equal((await store.list("Handoff", "%", 0, 1)).length, 0);
    },
  );
  await t.test(
    "drafts, credits, photos, calendar and examples stay scoped",
    async (sub) => {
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
      const rules = quality(a.person.id, a.id);
      const rejected = {
        result: "blocked" as const,
        reason: "rules" as const,
        revision: 0,
      };
      await Promise.all([
        x.finish(key, undefined, rejected),
        x.finish(key, undefined, rejected),
      ]);
      assert.deepEqual((await rules.report()).outcomes, [
        { ...rejected, recent: true, count: 1 },
      ]);
      assert.deepEqual(
        (await quality(b.person.id, b.id).report()).outcomes,
        [],
      );
      assert.equal((await x.ledger()).balance, 5);
      const interrupted = randomUUID();
      assert.ok((await x.reserve(interrupted, "carousel", true)).ready);
      assert.equal((await x.ledger()).held, 5);
      assert.ok((await x.reserve(interrupted, "carousel", true)).pending);
      assert.equal(
        (await x.generationStatus(interrupted, "carousel")).state,
        "pending",
      );
      assert.equal(
        (await y.generationStatus(interrupted, "carousel")).state,
        "unknown",
      );
      await root.query(
        "update generation_jobs set created_at=now()-interval '4 minutes' where workspace_id=$1 and key=$2",
        [a.id, interrupted],
      );
      await Promise.all([
        x.generationStatus(interrupted, "carousel"),
        x.ledger(),
        x.ledger(),
      ]);
      assert.equal(
        (await x.generationStatus(interrupted, "carousel")).state,
        "failed",
      );
      const recovered = await x.ledger();
      assert.equal(recovered.balance, 5);
      assert.equal(recovered.held, 0);
      assert.equal(
        recovered.events.filter(
          (e) => e.kind === "refund" && e.job === interrupted,
        ).length,
        1,
      );
      assert.ok((await x.reserve(interrupted, "carousel", true)).error);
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
      assert.deepEqual(await x.generationStatus(r.key, r.kind), {
        state: "done",
        result: id,
      });
      assert.equal((await x.generationStatus(r.key, "reel")).state, "unknown");
      assert.ok((await x.reserve(r.key, "reel", false)).error);
      assert.ok((await x.reserve(r.key, r.kind, true)).error);
      assert.equal((await x.ledger()).balance, 5);
      assert.equal(await y.item(id), undefined);
      const cal = planning(a.person.id, a.id),
        other = planning(b.person.id, b.id);
      assert.equal(await other.move(id, 1, null, new Date(), "UTC"), false);
      const team = editorial(a.person.id, a.id);
      const slot = new Date(Date.now() + 86400000);
      assert.ok(
        (await team.search({ plan: "undated" })).rows.some(
          (row) => row.id === id,
        ),
      );
      assert.equal(await cal.move(id, 1, null, slot, "UTC"), true);
      assert.match(
        (await x.edit(id, 1, d, slot, true)).error ?? "",
        /Automatic save paused/,
      );
      const rescheduled = await x.edit(id, 1, d, null);
      const planned = await team.search({ plan: "upcoming" });
      assert.ok(planned.rows.some((row) => row.id === id));
      assert.equal(planned.counts.upcoming, planned.total);
      assert.equal(
        (await editorial(b.person.id, b.id).search({ plan: "upcoming" })).counts
          .upcoming,
        0,
      );
      assert.ok(
        !(await team.search({ plan: "undated" })).rows.some(
          (row) => row.id === id,
        ),
      );
      assert.deepEqual(rescheduled.latest?.scheduledFor, slot);
      assert.equal(rescheduled.latest?.version, 1);
      assert.deepEqual((await x.item(id)).scheduledFor, slot);
      assert.equal(await cal.move(id, 1, null, new Date(), "UTC"), false);
      assert.equal(
        (await x.edit(id, 1, { ...d, caption: "A new opening" }, slot)).version,
        2,
      );
      assert.equal((await x.item(id)).scheduledFor, null);
      const stale = await x.edit(id, 1, d, null);
      assert.ok(stale.error);
      assert.equal(stale.latest?.data.caption, "A new opening");
      assert.equal(stale.latest?.version, 2);
      assert.equal((await y.edit(id, 1, d, null)).latest, undefined);
      const learning = intelligence(a.person.id, a.id);
      const [change] = await learning.openings();
      assert.equal(change.id, id);
      assert.deepEqual((await learning.openings(undefined, true))[0].steps, [
        { version: 2, opening: d.lines[0], captionWords: 3 },
      ]);
      assert.equal(change.captionBefore, d.caption);
      assert.equal(change.captionAfter, "A new opening");
      assert.deepEqual(change.original, d.lines);
      const later = new Date(Date.now() + 60000).toISOString();
      assert.deepEqual(await learning.openings(later), []);
      assert.deepEqual(await x.examples(undefined, undefined, later), []);
      assert.deepEqual(
        await intelligence(a.person.id, a.id, "manual:elsewhere").openings(),
        [],
      );
      assert.equal((await x.examples()).length, 1);
      assert.equal((await y.examples()).length, 0);
      await x.reset();
      assert.deepEqual(await learning.openings(), []);
      assert.equal((await x.examples()).length, 0);
      await sub.test(
        "restoring the original reel clears a later custom timing",
        async () => {
          const key = randomUUID();
          const initial = {
            ...d,
            kind: "reel" as const,
            lines: d.lines.slice(0, 5),
          };
          await x.reserve(key, "reel", false);
          const video = await x.finish(key, initial);
          assert.ok(video);
          const timed = await x.edit(
            video,
            1,
            { ...initial, cuts: [4, 8, 10, 13] },
            null,
          );
          assert.equal(timed.version, 2);
          const restored = await x.edit(
            video,
            2,
            (await x.versions(video))[1].data,
            null,
          );
          assert.equal(restored.version, 3);
          assert.equal((await x.item(video)).data.cuts, null);
          const changed = { ...initial, caption: "The final framing" };
          assert.equal(
            (
              await x.edit(
                video,
                3,
                { ...initial, caption: "Unfinished" },
                null,
              )
            ).version,
            4,
          );
          assert.equal((await x.edit(video, 4, changed, null)).version, 5);
          assert.equal(
            (await x.edit(video, 5, { ...changed, cuts: [4, 8, 10, 13] }, null))
              .version,
            6,
          );
          assert.deepEqual(
            (await x.examples(undefined, undefined, undefined, "reel")).map(
              (row) => row.copy.caption,
            ),
            [changed.caption],
          );
          assert.deepEqual(
            await x.examples(undefined, undefined, undefined, "carousel"),
            [],
          );
          assert.deepEqual(
            (await learning.openings()).map((row) => row.captionAfter),
            [changed.caption],
          );
          await x.reset();
          assert.deepEqual(await learning.openings(), []);
          assert.deepEqual(await x.examples(), []);
        },
      );
      const lib = library(a.person.id, a.id),
        otherLib = library(b.person.id, b.id);
      await lib.add("test", "test", Buffer.from("photo"));
      const image = (await lib.list())[0].id;
      const duplicate = randomUUID();
      await lib.add("Copy", "test", Buffer.from("photo"), duplicate);
      assert.equal((await lib.catalog()).filter((i) => i.duplicate).length, 2);
      assert.equal(
        (await otherLib.catalog()).some((i) => i.id === image),
        false,
      );
      await lib.remove(duplicate);
      assert.equal(
        (await lib.catalog()).find((i) => i.id === image)?.duplicate,
        false,
      );
      assert.equal(await otherLib.read(image), undefined);
      assert.equal((await lib.read(image))?.toString(), "photo");
      const keyImage = randomUUID();
      const addCrop = () =>
        lib.add("Sunset", "Landscapes", Buffer.from("crop"), keyImage);
      assert.deepEqual(await Promise.all([addCrop(), addCrop()]), [true, true]);
      assert.equal(
        (await lib.list()).filter((item) => item.id === keyImage).length,
        1,
      );
      assert.equal(await otherLib.read(keyImage), undefined);
      await otherLib.remove(keyImage);
      assert.equal((await lib.read(keyImage))?.toString(), "crop");
      await lib.remove(keyImage);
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
      assert.equal(
        (await team.search({ q: "new opening", goal: "Grow" })).total,
        1,
      );
      assert.equal(
        (await team.search({ q: "new opening", goal: "Sell" })).total,
        0,
      );
      assert.equal(
        (await team.search({ q: "new opening", reader: randomUUID() })).total,
        0,
      );
      assert.deepEqual(await team.byReader(randomUUID()), []);
      const matches = await team.findWork("NEW opening");
      assert.ok(matches.some((piece) => piece.id === id));
      assert.deepEqual(Object.keys(matches[0]).sort(), [
        "id",
        "kind",
        "review",
        "story",
        "title",
      ]);
      assert.deepEqual(await outsider.findWork("new opening"), []);
      assert.deepEqual(await team.findWork("new opening", randomUUID()), []);
      assert.deepEqual(await team.findWork("new%opening"), []);
      assert.equal((await detail()).events.length, 3);
      assert.ok("error" in (await act("approve")));
      const blockOpening = { ...standard, banned: ["new opening"] };
      assert.equal(await rules.save(blockOpening, 0), true);
      assert.equal(await rules.save(standard, 0), false);
      assert.ok("error" in (await act("submit")));
      assert.equal(
        (await quality(a.person.id, a.id, "manual:elsewhere").read()).revision,
        0,
      );
      assert.ok((await rules.report()).examples.some((row) => row.id === id));
      assert.equal(await rules.save(standard, 1), true);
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
      assert.ok(await ig.connect(connection));
      const connectionId = (await ig.list())[0].id;
      const releases = queue(a.person.id, a.id),
        when = new Date(Date.now() + 60000);
      assert.ok(await cal.move(id, 2, null, when, "UTC"));
      assert.equal(
        await queue(b.person.id, b.id).enqueue(id, 2, when, connectionId),
        false,
      );
      assert.equal(await releases.enqueue(id, 2, when, connectionId), true);
      assert.equal(await releases.enqueue(id, 2, when, connectionId), false);
      const queued = await releases.get(id, 2);
      assert.ok(queued);
      assert.equal(
        (await due()).some((j) => j.job === queued.id),
        false,
      );
      const claims = await Promise.all([
        releases.claim(queued.id, when),
        releases.claim(queued.id, when),
      ]);
      assert.equal(claims.filter(Boolean).length, 1);
      const claim = claims.find(Boolean)!;
      assert.ok(await releases.media(queued.id, claim.job.lease!));
      assert.equal(await releases.media(queued.id, randomUUID()), undefined);
      assert.ok(await releases.active(claim.job));
      assert.equal(await rules.save(blockOpening, 2), true);
      assert.equal(await releases.active(claim.job, true), false);
      assert.equal(await rules.save(standard, 3), true);
      await x.edit(id, 2, { ...d, caption: "Updated for review" }, when);
      assert.equal((await detail()).piece.review, "draft");
      assert.equal(await releases.active(claim.job, true), false);
      assert.equal((await releases.get(id, 2))?.status, "cancelled");
      await sub.test(
        "reel upload is mandatory, bound to approval and removed on cancellation",
        async () => {
          const job = randomUUID();
          await x.reserve(job, "reel", false);
          const video = await x.finish(job, {
            ...d,
            kind: "reel",
            lines: d.lines.slice(0, 5),
          });
          assert.ok(video);
          for (const action of ["submit", "approve"]) {
            const detail = await team.detail(video);
            assert.ok(detail);
            assert.deepEqual(
              await team.act({
                id: video,
                action,
                sequence: detail.piece.sequence,
                note: "",
              }),
              { id: video },
            );
          }
          assert.ok(await cal.move(video, 1, null, when, "UTC"));
          assert.equal(
            await releases.enqueue(video, 1, when, connectionId),
            false,
          );
          assert.equal(
            await releases.enqueue(
              video,
              1,
              when,
              connectionId,
              Buffer.from("invalid"),
            ),
            false,
          );
          const clip = Buffer.from("0000ftypisom000000000000moov0000mdat0000");
          assert.ok(await releases.enqueue(video, 1, when, connectionId, clip));
          const row = await releases.get(video, 1);
          assert.ok(row);
          const lease = await releases.claim(row.id, when);
          assert.ok(lease);
          assert.deepEqual(
            (await releases.media(row.id, lease.job.lease!))?.video,
            clip,
          );
          assert.ok(await releases.cancel(row.id));
          assert.equal(
            (
              await root.query("select from reel_media where release_id=$1", [
                row.id,
              ])
            ).rowCount,
            0,
          );
        },
      );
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
      assert.ok(!(await team.findWork("")).some((piece) => piece.id === id));
      await act("restore");
      assert.equal((await x.item(id)).review, "draft");
      await x.edit(id, 3, { ...d, style: { ...d.style, photo: image } }, null);
      assert.deepEqual(await act("submit"), { id });
      assert.deepEqual(await act("approve"), { id });
      await cal.move(id, 4, null, new Date(), "UTC");
      await lib.remove(image);
      assert.ok(
        (
          await x.edit(
            id,
            4,
            { ...d, style: { ...d.style, photo: image } },
            null,
          )
        ).error,
      );
      assert.equal((await x.item(id)).version, 4);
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
