import { importHistory } from "../lib/db/history";
import { domains, domainStore } from "../lib/commerce/domains";
import { kit, kitBatch, syncKit } from "../lib/commerce/kit";
import { audience } from "../lib/db/inbox";
import { claim, runJob } from "../lib/db/automation";
import { inbox } from "../lib/db/inbox";
import { social } from "../lib/db/social";
import { ingest, parseEvents } from "../lib/inbound";
import { seal } from "../lib/instagram";
import { report, affiliate } from "../lib/commerce/partners";
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import Stripe from "stripe";
import { provision, pool } from "../lib/db/scoped";
import { store, resolve, download } from "../lib/commerce/store";
import {
  signup,
  respond,
  dueMail,
  dispatch,
  proof,
} from "../lib/commerce/mail";
import { connectEvent, checkout, receive } from "../lib/commerce/payments";
import { billingEvent } from "../lib/commerce/plans";
import { content } from "../lib/db/content";
test("isolated storefront, confirmed signup, Stripe settlement, single-use delivery and billing", async (t) => {
  for (const value of [
    process.env.DATABASE_URL,
    process.env.DIRECT_DATABASE_URL,
  ])
    assert.equal(new URL(value!).host, "127.0.0.1:55432");
  assert.equal(process.env.LOCAL_MAILBOX, "true");
  Object.assign(process.env, {
    APP_URL: "https://studio.example.test",
    DELIVERY_SECRET: randomUUID(),
    EMAIL_DOMAIN_VERIFIED: "true",
    COMMERCE_EMAIL: "true",
    EMAIL_FROM: "studio@example.test",
    RESEND_API_KEY: "mock",
    STRIPE_ENABLED: "true",
    STRIPE_SECRET_KEY: "sk_test_local",
    STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_local",
    STRIPE_PRICE_CREDITS_SMALL: "price_test",
    SMALL_PACK_CREDITS: "50",
    BILLING_REQUIRED: "true",
  });
  const root = new pg.Client({
    connectionString: process.env.DIRECT_DATABASE_URL,
  });
  await root.connect();
  const ids: string[] = [];
  const partner = "ref-" + randomUUID().slice(0, 8);
  t.after(async () => {
    await root.query("delete from audit_log where actor=any($1::uuid[])", [
      ids,
    ]);
    await root.query("delete from partners where code=$1", [partner]);
    await root.query(
      "delete from workspaces where created_by=any($1::uuid[])",
      [ids],
    );
    await root.query("delete from users where id=any($1::uuid[])", [ids]);
    await root.end();
    await pool.end();
  });
  async function make() {
    const x = await provision(randomUUID() + "@example.test");
    ids.push(x.person.id);
    return x;
  }
  const a = await make(),
    b = await make(),
    w = a.id,
    shop = store(a.person.id, w),
    other = store(b.person.id, b.id);
  const handle = "shop-" + randomUUID().slice(0, 8),
    page = {
      handle,
      name: "Shop",
      bio: "",
      headline: "Books",
      theme: "Atelier",
      published: true,
      optin: true,
      welcome: ["Hello", "Two", "Five"],
    };
  assert.ok(await shop.save(page, 0));
  assert.equal(await other.save(page, 0), false);
  assert.equal((await resolve("public", handle))?.id, w);
  assert.equal(await shop.save(page, 0), false);
  await t.test(
    "Domain ownership, tenant isolation, expiry and removal",
    async () => {
      process.env.STOREFRONT_CNAME = "stores.example.test";
      const host = handle + ".example.test",
        d = domains(a.person.id, w);
      assert.equal(await d.add("studio.example.test"), false);
      assert.equal(await d.add("127.0.0.1"), false);
      assert.ok(await d.add(host));
      assert.equal(await domainStore(host), undefined);
      assert.equal(await domains(b.person.id, b.id).read(), undefined);
      const { challenge } = await d.read();
      const dns = {
        resolveCname: async () => ["stores.example.test."],
        resolveTxt: async () => [["ics=", challenge]],
      };
      assert.equal(
        await d.verify({ ...dns, resolveTxt: async () => [["wrong"]] }),
        false,
      );
      assert.equal(await domainStore(host), undefined);
      await root.query(
        "update storefront_domains set checked_at=null where workspace_id=$1",
        [w],
      );
      assert.ok(await d.verify(dns));
      assert.equal((await domainStore(host))?.handle, handle);
      await root.query(
        "update storefront_domains set verified_until=now() where workspace_id=$1",
        [w],
      );
      assert.equal(await domainStore(host), undefined);
      assert.ok(await d.remove(challenge));
    },
  );
  const email = "reader@example.test";
  const mails: string[] = [];
  const deliver: typeof fetch = async (_, init) => {
    mails.push(JSON.parse(String(init?.body)).html);
    return Response.json({ id: "mail" });
  };
  const drain = async () => {
    for (const job of (await dueMail()).filter((j) => j.workspace === w))
      await dispatch(job, deliver);
  };
  await Promise.all([signup(handle, email), signup(handle, email)]);
  await drain();
  assert.equal(mails.length, 1);
  const confirm = new URL(
    mails[0].split('href="')[1].split('"')[0].replaceAll("&amp;", "&"),
  ).searchParams;
  const target = confirm.get("target")!,
    code = confirm.get("code")!;
  assert.equal(await respond("confirm", b.id, target, code), false);
  assert.ok(await respond("confirm", w, target, code));
  assert.equal(await respond("confirm", w, target, code), false);
  await drain();
  assert.equal(mails.length, 2);
  const account = "acct_" + randomUUID();
  await root.query(
    "update shops set account=$2,ready=true where workspace_id=$1",
    [w, account],
  );
  const {
    rows: [o],
  } = await root.query(
    "insert into offers(workspace_id,name,price,currency,details,goal,instructions,keyword) values($1,'Book',900,'USD','Read','Sell offer','Help','book') returning id",
    [w],
  );
  await t.test(
    "opt-in worker claims once, sends a private keyword reply and honors late opt-out",
    async (t) => {
      const key = Buffer.alloc(32, 1),
        account = String(Date.now());
      Object.assign(process.env, {
        INSTAGRAM_INBOX: "true",
        INSTAGRAM_SEND: "true",
        INSTAGRAM_AUTOMATIC: "true",
        INSTAGRAM_PUBLIC_REPLIES: "true",
        META_APP_ID: "123",
        META_APP_SECRET: "test",
        META_GRAPH_VERSION: "v23.0",
        INSTAGRAM_REDIRECT_URI: process.env.APP_URL + "/api/instagram/callback",
        TOKEN_ENCRYPTION_KEY: key.toString("base64"),
      });
      const box = inbox(a.person.id, w);
      assert.ok(
        await social(a.person.id, w).connect({
          account,
          handle: "test",
          sealed: seal("mock", key, w + ":" + account),
          expires: new Date(Date.now() + 60000),
        }),
      );
      const comment = (text: string, n: string, sender = "111") =>
        ingest(
          parseEvents({
            object: "instagram",
            entry: [
              {
                id: account,
                time: Date.now(),
                changes: [
                  {
                    field: "comments",
                    value: { id: n, from: { id: sender }, text },
                  },
                ],
              },
            ],
          }),
        );
      await comment("book", "1");
      assert.ok(
        await box.configure(
          {
            enabled: true,
            automatic: true,
            acknowledge: true,
            zone: "UTC",
            opens: 0,
            closes: 24,
            cap: 4,
          },
          0,
        ),
      );
      await comment("book", "2");
      const work = (await Promise.all([claim(), claim()]))
        .flat()
        .filter((x) => x.workspace === w);
      assert.equal(work.length, 1);
      let count = 0,
        publicCount = 0;
      const send: typeof fetch = async (url, init) => {
        if (String(url).endsWith("/2/replies")) {
          assert.equal(count, 1);
          assert.deepEqual(JSON.parse(String(init?.body)), {
            message: "Thanks. I sent you a private message.",
          });
          publicCount++;
          return Response.json({ id: "123" });
        }
        const data = JSON.parse(String(init?.body));
        assert.equal(data.recipient.comment_id, "2");
        count++;
        return Response.json({ message_id: "out" });
      };
      assert.equal(await runJob(work[0], send), "sent");
      await runJob(work[0], send);
      assert.equal(publicCount, 1);
      await comment("book", "3");
      const [next] = (await claim()).filter((x) => x.workspace === w);
      await comment("STOP", "4");
      await runJob(next, send);
      assert.equal(count, 1);
      assert.ok((await box.detail(next.thread))?.lead.blocked);
      await t.test(
        "No public acknowledgement after uncertain delivery or disabled public replies",
        async () => {
          for (const disabled of [false, true]) {
            process.env.INSTAGRAM_PUBLIC_REPLIES = String(!disabled);
            const n = disabled ? "55" : "66";
            await comment("book", n, n);
            const job = (await claim()).find((x) => x.workspace === w)!;
            assert.ok(job);
            const paths: string[] = [];
            const fake: typeof fetch = async (url) => {
              paths.push(new URL(String(url)).pathname);
              return disabled
                ? Response.json({ message_id: n })
                : new Response(null, { status: 503 });
            };
            assert.equal(
              await runJob(job, fake),
              disabled ? "sent" : "unknown",
            );
            await runJob(job, fake);
            assert.deepEqual(paths, ["/v23.0/" + account + "/messages"]);
          }
        },
      );
      await t.test(
        "History stays read-only, respects opt-outs and deduplicates webhooks and repeat syncs",
        async () => {
          const date = new Date(Date.now() - 7200000).toISOString();
          const mock: typeof fetch = async (u) => {
            const url = new URL(String(u));
            assert.equal(url.hostname, "graph.instagram.com");
            if (url.searchParams.has("after"))
              return Response.json({ data: [] });
            if (url.pathname.endsWith("/media"))
              return Response.json({
                data: [
                  {
                    comments: {
                      data: [
                        {
                          id: "2",
                          from: { id: "111" },
                          text: "book",
                          timestamp: date,
                        },
                        {
                          id: "88",
                          from: { id: "333" },
                          text: "STOP",
                          timestamp: date,
                        },
                      ],
                    },
                  },
                ],
              });
            return Response.json({
              data: [
                {
                  messages: {
                    data: [
                      {
                        id: "msg",
                        created_time: date,
                        from: { id: "222" },
                        message: "book",
                      },
                      {
                        id: "r1",
                        created_time: date,
                        from: { id: account },
                        to: { data: [{ id: "222" }] },
                        message: "Read this",
                      },
                      {
                        id: "old",
                        created_time: "2020-01-01",
                        from: { id: "222" },
                        message: "old",
                      },
                    ],
                  },
                },
              ],
              paging: {
                next: "https://invalid.example/",
                cursors: { after: "ok" },
              },
            });
          };
          assert.equal(
            await importHistory(b.person.id, b.id, account, mock),
            undefined,
          );
          assert.deepEqual(await importHistory(a.person.id, w, account, mock), {
            count: 3,
            partial: false,
          });
          const all = await box.list();
          const thread = await box.detail(
            all.find((l) => l.sender === "222")!.id,
          );
          assert.equal(thread?.incoming, undefined);
          assert.equal(thread?.thread.length, 2);
          assert.ok(thread?.thread.every((m) => m.state === "history"));
          assert.ok(all.find((l) => l.sender === "333")?.blocked);
          assert.ok(!(await claim()).some((j) => j.workspace === w));
          assert.equal(
            await importHistory(a.person.id, w, account, mock),
            undefined,
          );
          await root.query(
            "update instagram_accounts set history_at=null where workspace_id=$1",
            [w],
          );
          assert.equal(
            (await importHistory(a.person.id, w, account, mock))?.count,
            0,
          );
        },
      );
    },
  );
  await t.test(
    "tenant-scoped Kit sync sends new consent and revocation",
    async () => {
      process.env.KIT_SYNC = "true";
      const client = kit(a.person.id, w);
      assert.ok(await client.configure("local-fake-credential"));
      assert.equal(await kit(b.person.id, b.id).status(), undefined);
      const list = audience(a.person.id, w);
      assert.ok(
        await list.add({
          name: "Alex",
          email: "test@example.test",
          source: "Test signup",
          consent: "on",
        }),
      );
      const paths: string[] = [];
      const mock: typeof fetch = async (url) => {
        paths.push(String(url));
        return Response.json({ subscriber: { id: 123 } });
      };
      const sync = async () => {
        for (const job of (await kitBatch()).filter((j) => j.workspace === w))
          await syncKit(job, mock);
      };
      await sync();
      await sync();
      await list.unsubscribe((await list.list("test@"))[0].id);
      await sync();
      assert.deepEqual(paths, [
        "https://api.kit.com/v4/subscribers",
        "https://api.kit.com/v4/subscribers/123/unsubscribe",
      ]);
      await client.configure(null);
    },
  );
  const pdf = new File(["%PDF-1.4\nfirst\n%%EOF"], "book.pdf");
  assert.equal(await other.file(o.id, pdf), false);
  assert.ok(await shop.file(o.id, pdf));
  const [product] = (await shop.read()).products;
  let order = "";
  const mock = {
    checkout: {
      sessions: {
        create: async (args: Stripe.Checkout.SessionCreateParams) => {
          assert.equal(args.line_items?.[0].price_data?.unit_amount, 900);
          order = String(args.metadata?.order_id);
          return { id: "cs_test", url: "mock" };
        },
      },
    },
  } as unknown as Stripe;
  assert.equal(await checkout(handle, product.file, mock), "mock");
  await shop.file(o.id, new File(["%PDF-1.4\nsecond\n%%EOF"], "new.pdf"));
  const token = proof("download", w, order);
  assert.equal(await download(token), undefined);
  const stripe = new Stripe("sk_test_local");
  const event = (amount: number, id: string) =>
    JSON.stringify({
      id,
      account,
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          id: "cs_test",
          mode: "payment",
          payment_status: "paid",
          payment_intent: "pi_test",
          metadata: { workspace_id: w, order_id: order },
          customer_details: { email },
          amount_total: amount,
          currency: "usd",
        },
      },
    });
  const post = (body: string, valid = true) =>
    receive(
      new Request("https://example.test", {
        method: "POST",
        body,
        headers: {
          "stripe-signature": stripe.webhooks.generateTestHeaderString({
            payload: body,
            secret: valid ? "whsec_local" : "wrong",
          }),
        },
      }),
      true,
      connectEvent,
    );
  assert.equal((await post(event(900, "bad"), false)).status, 400);
  assert.equal((await post(event(1, "wrong"))).status, 200);
  assert.equal((await shop.orders()).length, 0);
  await post(
    JSON.stringify({
      id: "evt_reverse",
      account,
      type: "charge.refunded",
      livemode: false,
      data: { object: { payment_intent: "pi_refunded" } },
    }),
  );
  await post(event(900, "reversed").replace("pi_test", "pi_refunded"));
  assert.equal((await shop.orders()).length, 0);
  const results = await Promise.all([
    post(event(900, "good")),
    post(event(900, "good")),
  ]);
  assert.ok(results.every((r) => r.status === 200));
  assert.equal((await shop.orders()).length, 1);
  assert.equal((await other.orders()).length, 0);
  await root.query("update mail_jobs set due=now() where workspace_id=$1", [w]);
  await drain();
  assert.equal(mails.length, 3);
  assert.ok(mails[2].includes(token));
  const files = (await Promise.all([download(token), download(token)])).filter(
    Boolean,
  );
  assert.equal(files.length, 1);
  assert.equal(files[0]?.bytes.toString(), await pdf.text());
  const ledger = content(a.person.id, w);
  assert.ok("error" in (await ledger.reserve(randomUUID(), "reply", true)));
  await root.query(
    "insert into accounts_billing(workspace_id,customer) values($1,'cus_test')",
    [w],
  );
  const host = process.env.ADMIN_HOST!;
  await assert.rejects(report(b.person.id, host));
  await root.query("update users set is_platform_admin=true where id=$1", [
    b.person.id,
  ]);
  await report(b.person.id, host, { op: "create", value: partner });
  const click = () =>
    root.query("select track_partner($1,$2) as ticket", [
      partner,
      "a".repeat(64),
    ]);
  const ticket = (await click()).rows[0].ticket;
  assert.equal((await click()).rows[0].ticket, ticket);
  assert.equal(await affiliate(ticket), partner);
  const invoice = {
    type: "invoice.paid",
    id: "evt_invoice",
    data: {
      object: {
        object: "invoice",
        customer: "cus_test",
        id: "in_test",
        status: "paid",
        amount_paid: 500,
        currency: "usd",
        metadata: {
          workspace_id: w,
          plan: "CREDITS_SMALL",
          affiliate_code: partner,
        },
        lines: {
          data: [
            {
              quantity: 1,
              pricing: { price_details: { price: "price_test" } },
            },
          ],
        },
      },
    },
  } as unknown as Stripe.Event;
  await billingEvent(invoice, mock);
  await billingEvent({ ...invoice, id: "another" }, mock);
  assert.equal((await ledger.ledger()).balance, 50);
  process.env.STRIPE_PRICE_STUDIO_MONTH = "price_month";
  process.env.STUDIO_PERIOD_CREDITS = "250";
  const sub = {
    object: "subscription",
    id: "sub_demo",
    customer: "cus_test",
    status: "trialing",
    metadata: { workspace_id: w },
    items: {
      data: [
        {
          price: { id: "price_month" },
          current_period_end: Math.floor(Date.now() / 1000) + 7200,
        },
      ],
    },
  };
  const subApi = {
    subscriptions: { retrieve: async () => sub },
  } as unknown as Stripe;
  const updated = (created: number) =>
    billingEvent(
      {
        id: "sub_" + created,
        type: "customer.subscription.updated",
        created,
        data: { object: sub },
      } as unknown as Stripe.Event,
      subApi,
    );
  await updated(1);
  const key2 = randomUUID();
  assert.ok((await ledger.reserve(key2, "reply", true)).ready);
  await ledger.finish(key2);
  sub.status = "canceled";
  await updated(2);
  assert.ok("error" in (await ledger.reserve(randomUUID(), "reply", true)));
  const summary = await report(b.person.id, host);
  const sale = summary.sales.find((r) => r.affiliate === partner)!;
  assert.equal(sale.commission, 200);
  await report(b.person.id, host, { op: "paid", value: sale.id });
  const final = await report(b.person.id, host, { op: "paid", value: sale.id });
  assert.equal(final.totals.find((r) => r.affiliate === partner)?.paid, 200);
});
