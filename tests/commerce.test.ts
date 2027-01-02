import { deliverBatch } from "../lib/commerce/mail";
import { emailPlans } from "../lib/commerce/plans-email";
import { contacts } from "../lib/commerce/contacts";
import { readNewsletter } from "../lib/commerce/origin";
import { voiceNotes } from "../lib/db/voice-notes";
import { validNote, verifyNote } from "../lib/voice-note";
import { GET as audioGET } from "../app/api/publish/media/voice/[token]/route";
import { storeOrigin, readOrigin } from "../lib/commerce/origin";
import { campaigns } from "../lib/commerce/campaigns";
import { POST as feedback } from "../app/api/webhooks/resend/route";
import { POST as unsubscribe } from "../app/api/audience/unsubscribe/route";
import { createHmac } from "node:crypto";
import { importHistory } from "../lib/db/history";
import { domains, domainStore } from "../lib/commerce/domains";
import { checkKitConsent, kit, kitBatch, syncKit } from "../lib/commerce/kit";
import { audience } from "../lib/db/inbox";
import { claim, runJob } from "../lib/db/automation";
import { inbox } from "../lib/db/inbox";
import { social } from "../lib/db/social";
import { ingest, parseEvents } from "../lib/inbound";
import { seal } from "../lib/instagram";
import { report, affiliate, managePartner } from "../lib/commerce/partners";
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
import {
  billingEvent,
  matchesPrice,
  purchasePlan,
} from "../lib/commerce/plans";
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
      journey: {
        days: [0, 3, 8],
        signupTag: "readers",
        branches: [
          {
            tag: "readers",
            subject: "Reader update",
            message: "Thanks for reading",
          },
          { tag: "readers" },
        ],
        gift: "https://example.test/guide",
      },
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
    const payload = JSON.parse(String(init?.body));
    if (mails.length < 2) {
      assert.equal(payload.from, "client@example.test");
      assert.equal(payload.reply_to, "team@example.test");
    }
    mails.push(payload.html);
    return Response.json({ id: randomUUID() });
  };
  const drain = async () => {
    for (const job of (await dueMail()).filter((j) => j.workspace === w))
      await dispatch(job, deliver);
  };
  process.env.CAMPAIGNS_ENABLED = "false";
  await signup(handle, email);
  await drain();
  assert.equal(mails.length, 0);
  await t.test(
    "confirmation-only lists work while marketing is disabled and never create a welcome backlog",
    async () => {
      const single = await make();
      const simple = "plain-" + randomUUID().slice(0, 8);
      assert.ok(
        await store(single.person.id, single.id).save(
          { ...page, handle: simple, journey: {}, welcome: ["", "", ""] },
          0,
        ),
      );
      await signup(simple, email);
      const jobs = (await dueMail()).filter((j) => j.workspace === single.id);
      assert.equal(jobs.length, 1);
      let html = "";
      await dispatch(jobs[0], async (_, init) => {
        html = JSON.parse(String(init?.body)).html;
        return Response.json({ id: randomUUID() });
      });
      const params = new URL(
        html.split('href="')[1].split('"')[0].replaceAll("&amp;", "&"),
      ).searchParams;
      assert.ok(
        await respond(
          "confirm",
          single.id,
          params.get("target")!,
          params.get("code")!,
        ),
      );
      assert.equal(
        (
          await root.query(
            "select id from mail_jobs where workspace_id=$1 and kind like 'welcome%'",
            [single.id],
          )
        ).rowCount,
        0,
      );
    },
  );
  Object.assign(process.env, {
    CAMPAIGNS_ENABLED: "true",
    RESEND_WEBHOOK_SECRET: "whsec_" + Buffer.alloc(32, 2).toString("base64"),
    MAILING_ADDRESS: "Test address",
    WORKSPACE_EMAIL_SENDERS: JSON.stringify({
      [w]: {
        from: "client@example.test",
        address: "Client address",
        replyTo: "team@example.test",
      },
    }),
  });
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
  assert.ok(mails[1].includes("https://example.test/guide"));
  assert.deepEqual(
    (
      await root.query(
        "select labels from subscribers where workspace_id=$1 and email=$2",
        [w, email],
      )
    ).rows[0].labels,
    ["readers"],
  );
  assert.deepEqual(
    (
      await root.query(
        "select round(extract(epoch from due-now())/86400)::int as days from mail_jobs where workspace_id=$1 and email=$2 and kind in ('welcome2','welcome5') order by due",
        [w, email],
      )
    ).rows,
    [{ days: 3 }, { days: 8 }],
  );
  assert.match(mails[1], /Client address/);
  await root.query(
    "update mail_jobs set due=now() where workspace_id=$1 and kind='welcome2'",
    [w],
  );
  await drain();
  assert.equal(mails.length, 3);
  assert.match(mails[2], /Thanks for reading/);
  assert.match(mails[2], /Reader update/);
  mails.pop();
  delete process.env.WORKSPACE_EMAIL_SENDERS;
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
      await root.query(
        "insert into accounts_billing(workspace_id,subscription,plan,status,valid_until) values($1,$2,'PRO_MONTH','active',now()+interval '1 day')",
        [w, "sub_auto_" + w],
      );
      t.after(async () => {
        await root.query("delete from accounts_billing where workspace_id=$1", [
          w,
        ]);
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
        "Keyword DMs send private audio once, including uncertain sends",
        async (t) => {
          const { Mp3Encoder } = await import("@breezystack/lamejs");
          const encoder = new Mp3Encoder(1, 44100, 64);
          const samples = Int16Array.from({ length: 44100 }, (_, i) =>
            Math.round(5000 * Math.sin(i * 0.05)),
          );
          const audio = Buffer.concat([
            Buffer.from(encoder.encodeBuffer(samples)),
            Buffer.from(encoder.flush()),
          ]);
          assert.ok(validNote(audio));
          assert.ok(!validNote(audio.subarray(0, -1)));
          const notes = voiceNotes(a.person.id, w);
          assert.equal(await notes.save(o.id, "wrong", null, audio), false);
          assert.ok(await notes.save(o.id, "book", null, audio));
          assert.equal(await notes.save(o.id, "book", null, audio), false);
          const [note] = await notes.list();
          assert.equal(
            await voiceNotes(b.person.id, b.id).read(o.id, note.id),
            undefined,
          );
          let ticket = "";
          const read = (token: string) =>
            audioGET(
              new Request("https://studio.example.test/", {
                headers: { Range: "bytes=0-19" },
              }),
              { params: Promise.resolve({ token }) },
            );
          for (const sender of ["789", "790"]) {
            const events = parseEvents({
              object: "instagram",
              entry: [
                {
                  id: account,
                  messaging: [
                    {
                      sender: { id: sender },
                      recipient: { id: account },
                      timestamp: Date.now(),
                      message: { mid: "voice-" + sender, text: "Please BOOK" },
                    },
                  ],
                },
              ],
            });
            await ingest(events);
            await ingest(events);
            const [job] = (await claim()).filter((x) => x.workspace === w);
            assert.ok(job);
            const calls: {
              url: string;
              body: {
                recipient: { id: string };
                message: {
                  attachment: { type: string; payload: { url: string } };
                };
              };
            }[] = [];
            const fake: typeof fetch = async (url, init) => {
              calls.push({
                url: String(url),
                body: JSON.parse(String(init?.body)),
              });
              return sender === "789"
                ? Response.json({ message_id: "ok" })
                : new Response(null, { status: 503 });
            };
            assert.equal(
              await runJob(job, fake),
              sender === "789" ? "sent" : "unknown",
            );
            await runJob(job, fake);
            assert.equal(calls.length, 1);
            assert.ok(calls[0].url.endsWith("/messages"));
            assert.deepEqual(calls[0].body.recipient, { id: sender });
            const attachment = calls[0].body.message.attachment;
            assert.equal(attachment.type, "audio");
            ticket = attachment.payload.url.split("/").pop()!;
            assert.equal(verifyNote(ticket)?.id, note.id);
            assert.equal((await read("bad" + ticket)).status, 404);
            const response = await read(ticket);
            assert.equal(response.status, 206);
            assert.equal(response.headers.get("Content-Type"), "audio/mpeg");
            assert.deepEqual(
              Buffer.from(await response.arrayBuffer()),
              audio.subarray(0, 20),
            );
          }
          await t.test(
            "Review is account-scoped and holds interrupted sends for manual confirmation",
            async () => {
              const review = (await box.reviews()).find(
                (r) => r.handle === "790",
              )!;
              assert.ok(review);
              const [activity] = await box.deliveryActivity();
              assert.equal(activity.audio, 1);
              assert.equal(activity.review, 2);
              assert.equal(activity.confirmed, 4);
              assert.deepEqual(
                await inbox(b.person.id, b.id).deliveryActivity(),
                [],
              );
              assert.deepEqual(
                await inbox(a.person.id, w, "practice").deliveryActivity(),
                [],
              );
              assert.ok((await box.detail(review.lead))?.pending);
              assert.equal(
                await inbox(b.person.id, b.id).review(
                  review.lead,
                  review.id,
                  "verified",
                ),
                false,
              );
              assert.equal(
                await inbox(a.person.id, w, "practice").review(
                  review.lead,
                  review.id,
                  "verified",
                ),
                false,
              );
              assert.equal(
                await box.review(review.lead, review.id, "retry"),
                false,
              );
              await root.query(
                "update inbox_messages set state='sending' where id=$1",
                [review.id],
              );
              assert.equal(
                await box.review(review.lead, review.id, "verified"),
                false,
              );
              await root.query(
                "update inbox_messages set sent=now()-interval '3 minutes' where id=$1",
                [review.id],
              );
              assert.ok((await box.reviews()).some((x) => x.id === review.id));
              const decisions = await Promise.all([
                box.review(review.lead, review.id, "unconfirmed"),
                box.review(review.lead, review.id, "unconfirmed"),
              ]);
              assert.equal(decisions.filter(Boolean).length, 1);
              const resolved = await box.detail(review.lead);
              assert.ok(resolved?.lead.paused);
              assert.equal(resolved.pending, false);
              assert.equal(resolved.attempt?.state, "unconfirmed");
              assert.equal(
                resolved.thread.filter((m) => m.event === "review:" + review.id)
                  .length,
                1,
              );
              assert.equal(
                await box.review(review.lead, review.id, "verified"),
                false,
              );
              assert.ok(!(await box.reviews()).some((x) => x.id === review.id));
            },
          );
          assert.ok(await notes.save(o.id, "book", note.id, null));
          assert.equal((await read(ticket)).status, 404);
        },
      );
      await t.test(
        "History stays read-only, respects opt-outs and deduplicates webhooks and repeat syncs",
        async () => {
          const receipts = () =>
            social(a.person.id, w)
              .lastDeliveries()
              .then((events) =>
                events.sort((a, b) => a.channel.localeCompare(b.channel)),
              );
          const before = await receipts();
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
          assert.deepEqual(await receipts(), before);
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
      assert.ok(
        await list.add({
          name: "Dana",
          email: "kit-out@example.test",
          source: "Workshop",
          consent: "on",
        }),
      );
      await sync();
      const contact = (await list.list("kit-out@"))[0];
      const read = (state: string) =>
        checkKitConsent(a.person.id, w, contact.id, async () =>
          Response.json({
            subscriber: { id: 123, email_address: contact.email, state },
          }),
        );
      assert.ok(await read("active"));
      await assert.rejects(read("inactive"));
      assert.equal(await read("cancelled"), false);
      assert.equal((await list.list("kit-out@"))[0].status, "Unsubscribed");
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
  const originId = randomUUID();
  await root.query(
    "insert into post_results(id,workspace_id,title,platform,format,intent,published,reach,likes,comments,saves,shares) values($1,$2,'Launch','Instagram','Reel','Sell',now(),100,10,1,2,3)",
    [originId, w],
  );
  const ref = storeOrigin(w, originId);
  assert.equal(readOrigin(randomUUID(), ref), null);
  assert.equal(readOrigin(w, ref.slice(0, -1) + "!"), null);
  assert.equal(await checkout(handle, product.file, mock, ref), "mock");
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
  assert.equal((await shop.orders())[0].origin_title, "Launch");
  assert.equal((await shop.byPost([originId]))[0].amount, "900");
  assert.deepEqual(await other.byPost([originId]), []);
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
  await managePartner(b.person.id, host, {
    op: "create",
    value: partner,
    email: partner + "@example.test",
  });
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
  const sub = {
    object: "subscription",
    id: "sub_demo",
    customer: "cus_test",
    status: "trialing",
    metadata: { workspace_id: w, affiliate_code: partner },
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
  await t.test(
    "a consented code reaches the trial subscription as well as the checkout session",
    async () => {
      process.env.STRIPE_WEBHOOK_SECRET = "whsec_fixture";
      const api = {
        prices: {
          retrieve: async () => ({
            id: "price_month",
            active: true,
            billing_scheme: "per_unit",
            type: "recurring",
            currency: "usd",
            unit_amount: 9900,
            recurring: {
              interval: "month",
              interval_count: 1,
              usage_type: "licensed",
            },
          }),
        },
        checkout: {
          sessions: {
            create: async (params: Stripe.Checkout.SessionCreateParams) => {
              assert.equal(params.metadata?.affiliate_code, partner);
              assert.equal(
                params.subscription_data?.metadata?.affiliate_code,
                partner,
              );
              assert.equal(params.subscription_data?.trial_period_days, 7);
              return { url: "mock-subscription" };
            },
          },
        },
      } as unknown as Stripe;
      assert.equal(
        await purchasePlan(
          a.person.id,
          w,
          "STUDIO_MONTH",
          api,
          await affiliate(ticket),
        ),
        "mock-subscription",
      );
      delete process.env.STRIPE_WEBHOOK_SECRET;
    },
  );
  await updated(1);
  await t.test(
    "checkout checks mode, cadence, listed monthly amounts and duplicate price IDs",
    async () => {
      const price = {
        id: "price_month",
        active: true,
        billing_scheme: "per_unit",
        type: "recurring",
        currency: "usd",
        unit_amount: 9900,
        recurring: {
          interval: "month",
          interval_count: 1,
          usage_type: "licensed",
        },
      } as Stripe.Price;
      assert.equal(matchesPrice("STUDIO_MONTH", price), true);
      for (const invalid of [
        { ...price, unit_amount: 99000 },
        { ...price, currency: "eur" },
        { ...price, active: false },
        {
          ...price,
          recurring: { ...price.recurring!, interval: "year" as const },
        },
        { ...price, recurring: { ...price.recurring!, interval_count: 2 } },
        { ...price, recurring: null, type: "one_time" as const },
      ])
        assert.equal(matchesPrice("STUDIO_MONTH", invalid), false);
      process.env.STRIPE_PRICE_PRO_MONTH = "price_month";
      assert.equal(matchesPrice("STUDIO_MONTH", price), false);
      delete process.env.STRIPE_PRICE_PRO_MONTH;
      process.env.STRIPE_WEBHOOK_SECRET = "whsec_fixture";
      const badPrice = {
        prices: { retrieve: async () => ({ ...price, unit_amount: 99999 }) },
      } as unknown as Stripe;
      assert.equal(
        await purchasePlan(a.person.id, w, "STUDIO_MONTH", badPrice),
        undefined,
      );
      delete process.env.STRIPE_WEBHOOK_SECRET;
    },
  );
  await t.test(
    "zero-dollar trials and failed payments grant nothing, recovered renewals credit once",
    async () => {
      const payment = (
        objectId: string,
        amount: number,
        api = subApi,
        created = 1,
        failed = false,
      ) =>
        billingEvent(
          {
            type: failed ? "invoice.payment_failed" : "invoice.paid",
            created,
            id: randomUUID(),
            data: {
              object: {
                object: "invoice",
                customer: "cus_test",
                id: objectId,
                status: failed ? "open" : "paid",
                amount_paid: failed ? 0 : amount,
                currency: "usd",
                billing_reason: amount
                  ? "subscription_cycle"
                  : "subscription_create",
                parent: { subscription_details: { subscription: sub.id } },
                lines: {
                  data: [
                    {
                      quantity: 1,
                      pricing: { price_details: { price: "price_month" } },
                    },
                  ],
                },
              },
            },
          } as unknown as Stripe.Event,
          api,
        );
      await payment("in_trial", 0);
      const wrong = {
        subscriptions: {
          retrieve: async () => ({ ...sub, customer: "different" }),
        },
      } as unknown as Stripe;
      await payment("in_wrong", 9900, wrong);
      assert.equal((await ledger.ledger()).balance, 50);
      sub.status = "past_due";
      await payment("in_month", 9900, subApi, 2, true);
      assert.equal((await ledger.ledger()).balance, 50);
      assert.ok("error" in (await ledger.reserve(randomUUID(), "reply", true)));
      sub.status = "active";
      await Promise.all([
        payment("in_month", 9900, subApi, 3),
        payment("in_month", 9900, subApi, 3),
      ]);
      // Late failure delivery must not undo the recovered renewal.
      sub.status = "past_due";
      await payment("in_month", 9900, subApi, 2, true);
      sub.status = "active";
      assert.equal((await ledger.ledger()).balance, 350);
    },
  );
  const key2 = randomUUID();
  assert.ok((await ledger.reserve(key2, "reply", true)).ready);
  assert.equal((await ledger.ledger()).balance, 349);
  await Promise.all([ledger.finish(key2), ledger.finish(key2)]);
  assert.equal((await ledger.ledger()).balance, 350);
  const completed = randomUUID();
  assert.ok((await ledger.reserve(completed, "reply", true)).ready);
  assert.equal(await ledger.finishReply(completed, completed), true);
  assert.equal(await ledger.finishReply(completed, completed), false);
  assert.equal(
    (await ledger.reserve(completed, "reply", true)).result,
    completed,
  );
  assert.equal((await ledger.ledger()).balance, 349);
  sub.status = "canceled";
  await updated(4);
  assert.ok("error" in (await ledger.reserve(randomUUID(), "reply", true)));
  await t.test(
    "verified invoices earn 20% once per sale, even across simultaneous settlement attempts",
    async () => {
      const summary = await report(b.person.id, host, { code: partner });
      assert.equal(summary.sales.length, 2);
      assert.equal(
        summary.sales.find((r) => r.object_id === "in_month")?.commission,
        1980,
      );
      const sale = summary.sales.find((r) => r.object_id === "in_test")!;
      assert.equal(sale.commission, 100);
      assert.equal(
        summary.totals.find((t) => t.affiliate === partner)?.owed,
        2080,
      );
      const charge = {
        status: "succeeded",
        paid: true,
        captured: true,
        amount_captured: 500,
        amount_refunded: 0,
        disputed: false,
        currency: "usd",
      };
      const api = {
        invoices: {
          retrieve: async () => ({
            id: "in_test",
            currency: "usd",
            amount_paid: 500,
            status: "paid",
            payments: {
              data: [
                {
                  status: "paid",
                  amount_paid: 500,
                  payment: {
                    type: "payment_intent",
                    payment_intent: "pi_example",
                  },
                },
              ],
            },
          }),
        },
        paymentIntents: {
          retrieve: async () => ({
            status: "succeeded",
            latest_charge: charge,
          }),
        },
      } as unknown as Stripe;
      const pay = (amount: number) =>
        managePartner(
          b.person.id,
          host,
          { op: "paid", value: sale.id, amount, reference: "transfer-123" },
          api,
        );
      charge.disputed = true;
      assert.ok("error" in (await pay(100)));
      assert.equal(
        (await report(b.person.id, host, { status: "review", code: partner }))
          .sales[0].id,
        sale.id,
      );
      charge.disputed = false;
      charge.amount_refunded = 101;
      assert.ok("error" in (await pay(100)));
      const results = await Promise.all([pay(80), pay(80)]);
      assert.equal(results.filter((r) => "notice" in r).length, 1);
      const final = await report(b.person.id, host, {
        code: partner,
        status: "paid",
      });
      assert.equal(final.sales[0].settlement_ref, "transfer-123");
      assert.equal(final.totals.find((r) => r.affiliate === partner)?.paid, 80);
      charge.amount_refunded = 500;
      await managePartner(
        b.person.id,
        host,
        { op: "check", value: sale.id },
        api,
      );
      const reviewed = await report(b.person.id, host, {
        code: partner,
        status: "review",
      });
      assert.equal(
        reviewed.totals.find((r) => r.affiliate === partner)?.overpaid,
        80,
      );
      assert.equal(reviewed.sales[0].commission, 0);
    },
  );
  await t.test(
    "Newsletters require approval, deduplicate and recheck consent before dispatch",
    async () => {
      const api = campaigns(a.person.id, w),
        list = audience(a.person.id, w);
      for (const mail of [
        "skip@example.test",
        "click@example.test",
        "early@example.test",
        "bounce@example.test",
      ])
        assert.ok(
          await list.add({
            email: mail,
            name: "",
            source: "Recorded form",
            consent: "on",
          }),
        );
      const draft = await api.save({
        subject: "<News>",
        body: "Hello <readers>",
      });
      assert.ok(draft);
      assert.equal((await campaigns(b.person.id, b.id).list()).length, 0);
      const at = new Date(Date.now() + 3600000).toISOString().slice(0, 16);
      const review = (await api.list()).find((row) => row.id === draft)!;
      process.env.CAMPAIGNS_ENABLED = "false";
      assert.equal(
        await api.schedule(
          draft,
          at,
          "UTC",
          1,
          review.eligible,
          review.fingerprint,
        ),
        false,
      );
      const secret = Buffer.alloc(32, 2);
      Object.assign(process.env, {
        CAMPAIGNS_ENABLED: "true",
        RESEND_WEBHOOK_SECRET: "whsec_" + secret.toString("base64"),
        MAILING_ADDRESS: "Studio test",
      });
      const schedule = () =>
        api.schedule(draft, at, "UTC", 1, review.eligible, review.fingerprint);
      assert.deepEqual((await Promise.all([schedule(), schedule()])).sort(), [
        false,
        true,
      ]);
      const second = await api.save({ subject: "Two", body: "More" });
      assert.ok(second);
      assert.equal(
        await api.schedule(
          second,
          at,
          "UTC",
          1,
          review.eligible,
          review.fingerprint,
        ),
        false,
      );
      assert.ok(await api.cancel(second));
      await list.unsubscribe((await list.list("skip@"))[0].id);
      await root.query("update campaigns set scheduled=now() where id=$1", [
        draft,
      ]);
      await root.query("update mail_jobs set due=now() where campaign=$1", [
        draft,
      ]);
      const delivered = new Map<
        string,
        { id: string; url: string; html: string }
      >();
      for (const job of (await dueMail()).filter((j) => j.workspace === w)) {
        await dispatch(job, async (_, init) => {
          const body = JSON.parse(String(init?.body));
          const id = randomUUID();
          if (body.to[0] === "early@example.test")
            await root.query("select suppress_delivery($1,$2,'complained')", [
              id,
              body.to[0],
            ]);
          delivered.set(body.to[0], {
            id,
            url: body.headers["List-Unsubscribe"].slice(1, -1),
            html: body.html,
          });
          return Response.json({ id });
        });
      }
      assert.equal(delivered.has("skip@example.test"), false);
      const sent = delivered.get("click@example.test")!;
      assert.ok(
        sent.html.includes("&lt;News&gt;") &&
          sent.html.includes("&lt;readers&gt;"),
      );
      const opt = await unsubscribe(
        new Request(sent.url, {
          method: "POST",
          body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }),
        }),
      );
      assert.equal(opt.status, 204);
      assert.equal((await list.list("click@"))[0].status, "Unsubscribed");
      const bounced = delivered.get("bounce@example.test")!;
      const event = JSON.stringify({
        type: "email.bounced",
        data: { email_id: bounced.id, to: ["bounce@example.test"] },
      });
      const notify = async (time: number, body: string) => {
        const sig = createHmac("sha256", secret)
          .update("evt." + time + "." + event)
          .digest("base64");
        return feedback(
          new Request("https://studio.example.test/api/webhooks/resend", {
            method: "POST",
            body,
            headers: {
              "svix-id": "evt",
              "svix-timestamp": String(time),
              "svix-signature": "v1," + sig,
            },
          }),
        );
      };
      const now = Math.floor(Date.now() / 1000);
      assert.equal((await notify(now - 600, event)).status, 403);
      assert.equal((await notify(now, event + " ")).status, 403);
      assert.equal((await list.list("bounce@"))[0].status, "Subscribed");
      for (let i = 0; i < 2; i++)
        assert.equal((await notify(now, event)).status, 204);
      assert.equal((await list.list("bounce@"))[0].status, "Unsubscribed");
      const summary = (await api.list()).find((r) => r.id === draft)!;
      assert.equal((await list.list("early@"))[0].status, "Unsubscribed");
      assert.equal(summary.failed, 2);
      assert.equal(summary.skipped, 1);
      const people = contacts(a.person.id, w);
      const csv =
        "email,first_name,tags,field_city,status\nclick@example.test,No,workshop,Tampa,active\na1@example.test,Anna,workshop|summer,Miami,active\na2@example.test,Al,workshop,Miami,subscribed\na3@example.test,Ada,workshop,Paris,confirmed";
      assert.equal(
        await people.importCsv(csv, "Workshop form", false),
        undefined,
      );
      assert.deepEqual(await people.importCsv(csv, "Workshop form", true), {
        added: 3,
        total: 4,
      });
      assert.equal((await list.list("click@"))[0].status, "Unsubscribed");
      const tagged = await list.list("", 0, 10, "workshop");
      assert.equal(tagged.length, 3);
      assert.ok(tagged.some((c) => c.attributes.city === "Paris"));
      const letter = {
        subject: "A",
        alternate: "B",
        body: "Hi {{first_name}}!",
        tag: "Workshop",
        segment: "Prospects",
        button: "Read more",
      };
      const news = await api.save(letter);
      assert.ok(news);
      assert.equal(await api.save(letter, { id: news, revision: 1 }), news);
      assert.equal(
        await api.save(letter, { id: news, revision: 1 }),
        undefined,
      );
      const later = new Date(Date.now() + 3 * 86400000)
        .toISOString()
        .slice(0, 16);
      const { fingerprint } = (await api.list()).find(
        (row) => row.id === news,
      )!;
      assert.equal(
        await api.schedule(news, later, "UTC", 1, 3, fingerprint),
        false,
      );
      assert.equal(
        await api.schedule(news, later, "UTC", 2, 4, fingerprint),
        false,
      );
      assert.equal(
        await api.schedule(news, later, "UTC", 2, 3, fingerprint),
        true,
      );
      assert.equal(
        await api.save(letter, { id: news, revision: 2 }),
        undefined,
      );
      const jobs = (
        await root.query(
          "select id,target,variant from mail_jobs where campaign=$1 order by variant",
          [news],
        )
      ).rows;
      assert.deepEqual(
        jobs.map((j) => j.variant),
        ["A", "A", "B"],
      );
      assert.equal(await people.update(jobs[0].target, "other"), true);
      await root.query("update campaigns set scheduled=now() where id=$1", [
        news,
      ]);
      await root.query("update mail_jobs set due=now() where campaign=$1", [
        news,
      ]);
      const variants: string[] = [];
      for (const j of jobs)
        await dispatch(
          { actor: a.person.id, workspace: w, job: j.id },
          async (_, init) => {
            const data = JSON.parse(String(init?.body));
            assert.match(data.text, /Hi A[a-z]+!/);
            const ref = data.text.match(/ref=([\w.-]+)/)[1];
            assert.equal(readNewsletter(b.id, ref), undefined);
            const attribution = readNewsletter(w, ref)!;
            assert.equal(attribution.id, news);
            variants.push(attribution.variant);
            return Response.json({ id: randomUUID() });
          },
        );
      assert.deepEqual(variants, ["A", "B"]);
    },
  );
  await t.test(
    "segments, flow rollback, concurrency, exclusion at dispatch and cancellation",
    async () => {
      const client = await make(),
        id = client.id,
        actor = client.person.id;
      assert.ok(
        await store(actor, id).save(
          { ...page, handle: "flow-" + randomUUID().slice(0, 8) },
          0,
        ),
      );
      const people = contacts(actor, id);
      await people.importCsv(
        "email,tags\none@example.test,launch\ntwo@example.test,launch|vip\nthree@example.test,other",
        "Workshop form",
        true,
      );
      const api = emailPlans(actor, id),
        settings = { segment: "Prospects", tag: "launch", exclude: "vip" };
      const segment = await api.save({ name: "Workshop", settings, steps: [] });
      assert.ok(segment);
      assert.equal((await api.list())[0].eligible, 1);
      assert.equal((await emailPlans(b.person.id, b.id).list()).length, 0);
      const steps = [0, 2].map((day) => ({
        day,
        subject: "Day " + day,
        body: "Your message",
      }));
      const key = await api.save({ name: "Series", settings, steps });
      assert.ok(key);
      const at = (days: number) =>
        new Date(Date.now() + days * 86400000).toISOString().slice(0, 16);
      const single = campaigns(actor, id);
      const existing = await single.save({
        subject: "Other",
        body: "Already booked",
      });
      const existingReview = (await single.list())[0];
      const review = (await api.list()).find((p) => p.id === key)!;
      assert.ok(
        existing &&
          (await single.schedule(
            existing,
            at(4),
            "UTC",
            1,
            existingReview.eligible,
            existingReview.fingerprint,
          )),
      );
      assert.equal(
        await api.schedule(key, 1, at(2), "UTC", 1, review.fingerprint),
        false,
      );
      assert.equal((await single.list()).length, 1);
      assert.ok(await single.cancel(existing));
      assert.equal(
        await api.schedule(key, 1, at(2), "UTC", 2, review.fingerprint),
        false,
      );
      await root.query(
        "update subscribers set email='changed@example.test' where workspace_id=$1 and email='one@example.test'",
        [id],
      );
      assert.equal((await api.list()).find((p) => p.id === key)?.eligible, 1);
      assert.equal(
        await api.schedule(key, 1, at(2), "UTC", 1, review.fingerprint),
        false,
      );
      assert.equal((await single.list()).length, 1);
      await root.query(
        "update subscribers set email='one@example.test' where workspace_id=$1 and email='changed@example.test'",
        [id],
      );
      const enroll = () =>
        api.schedule(key, 1, at(2), "UTC", 1, review.fingerprint);
      assert.equal(
        (await Promise.all([enroll(), enroll()])).filter(Boolean).length,
        1,
      );
      assert.equal((await api.list()).find((p) => p.id === key)?.pending, 2);
      await root.query(
        "update subscribers set labels=array['launch','vip'] where workspace_id=$1",
        [id],
      );
      await root.query(
        "update campaigns set scheduled=now() where flow_id=$1 and subject='Day 0'",
        [key],
      );
      await root.query(
        "update mail_jobs set due=now() where campaign in (select id from campaigns where flow_id=$1 and subject='Day 0')",
        [key],
      );
      const jobs = (await dueMail()).filter((j) => j.workspace === id);
      assert.equal(jobs.length, 1);
      let sent = false;
      await dispatch(jobs[0], async () => {
        sent = true;
        return Response.json({ id: randomUUID() });
      });
      assert.equal(sent, false);
      assert.equal((await api.list()).find((p) => p.id === key)?.pending, 1);
      await root.query(
        "update subscribers set labels=array['launch'] where workspace_id=$1",
        [id],
      );
      await root.query(
        "update campaigns set scheduled=now() where flow_id=$1 and subject='Day 2'",
        [key],
      );
      await root.query(
        "update mail_jobs set due=now() where workspace_id=$1 and state='queued'",
        [id],
      );
      const waiting = (await dueMail()).find((j) => j.workspace === id)!;
      let requests = 0;
      assert.equal(
        await deliverBatch([waiting, waiting], Infinity, async (job) => {
          requests++;
          return dispatch(
            job,
            async () =>
              new Response(null, {
                status: 429,
                headers: { "Retry-After": "900" },
              }),
          );
        }),
        false,
      );
      assert.equal(requests, 1);
      assert.equal(
        (
          await root.query(
            "select state='queued' and attempts=1 and due>now()+interval '14 minutes' as deferred from mail_jobs where id=$1",
            [waiting.job],
          )
        ).rows[0].deferred,
        true,
      );
      const expired = (
        await root.query(
          "update mail_jobs set due=now(),attempts=4 where workspace_id=$1 and state='queued' returning id",
          [id],
        )
      ).rows[0].id;
      const exhausted = { workspace: id, actor, job: expired };
      assert.equal(
        await dispatch(exhausted, async () => {
          sent = true;
          return Response.json({ id: randomUUID() });
        }),
        false,
      );
      assert.equal(sent, false);
      assert.equal(
        (await root.query("select state from mail_jobs where id=$1", [expired]))
          .rows[0].state,
        "failed",
      );
      let seen = 0;
      assert.equal(
        await deliverBatch([exhausted, exhausted], Infinity, async () => {
          if (++seen === 1) throw Error("simulated outage");
          return true;
        }),
        false,
      );
      assert.equal(seen, 2);
      await deliverBatch([exhausted], 0, async () => {
        seen++;
        return true;
      });
      assert.equal(seen, 2);
      assert.equal(await api.stop(key, 1), false);
      assert.ok(await api.stop(key, 2));
      assert.ok(
        (await single.list()).every((r) => r.pending === 0 && r.cancelled),
      );
    },
  );
});
