import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import test from "node:test";
import pg from "pg";
import Stripe from "stripe";
import { localBenchmark } from "../scripts/local-benchmark";
import {
  guestCheckout,
  privateCheckout,
  privateCheckoutEnabled,
} from "../lib/commerce/private-checkout";
import {
  billing,
  billingEvent,
  purchasePlan,
  activePass,
  recoverPass,
} from "../lib/commerce/plans";
import {
  issuePasswordLink,
  setPassword,
  passwordSession,
} from "../lib/auth/password";
import { setupUrl } from "../lib/auth/email";
import { receive } from "../lib/commerce/payments";
import { introInvoiceMatches, passMatches } from "../lib/commerce/studio-intro";
import { invoicePayment } from "../lib/commerce/invoice-pass";
import { digest, provision, pool } from "../lib/db/scoped";
import { workspaceLimits } from "../lib/db/tier";
import { content } from "../lib/db/content";

test("Only the invitation setup returns to the fixed checkout path", () => {
  const origin = "https://studio.example.test";
  assert.equal(setupUrl(origin, true).href, origin + "/login?setup=1&tool=dan");
  assert.equal(setupUrl(origin).href, origin + "/login?setup=1");
});

test("The first invoice allows tax only on the $1 first month", () => {
  const invoice = {
    currency: "usd",
    amount_paid: 108,
    total: 108,
    total_excluding_tax: 100,
  };
  assert.equal(introInvoiceMatches(invoice), true);
  assert.equal(
    introInvoiceMatches({ ...invoice, total_excluding_tax: 107 }),
    false,
  );
  assert.equal(introInvoiceMatches({ ...invoice, amount_paid: 110 }), false);
  assert.equal(introInvoiceMatches({ ...invoice, currency: "eur" }), false);
});

test("Dan’s single-use $1 payment grants one calendar month of Studio without subscribing", async (t) => {
  const { admin } = localBenchmark();
  const root = new pg.Client({ connectionString: admin });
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
  const code = randomUUID();
  const secret = "whsec_" + randomUUID();
  Object.assign(process.env, {
    STRIPE_SECRET_KEY: "sk_test_mock",
    STRIPE_WEBHOOK_SECRET: secret,
    BILLING_REQUIRED: "true",
    STRIPE_ENABLED: "true",
    STRIPE_PRICE_STUDIO_MONTH: "price_studio",
    APP_URL: "https://studio.example.test",
    AUTH_SECRET: randomUUID(),
    STUDIO_TRIAL_CREDITS: "0",
  });
  const make = async (verified = true) => {
    const account = await provision(
      randomUUID() + "@example.test",
      null,
      verified ? new Date() : null,
    );
    ids.push(account.person.id);
    return account;
  };
  const outage = await make();
  const a = await make(),
    b = await make(),
    unverified = await make(false),
    wrong = await make();
  const sessions = new Map<string, Stripe.Checkout.Session>();
  let creates = 0;
  const price = {
    id: "price_studio",
    active: true,
    livemode: false,
    currency: "usd",
    unit_amount: 9900,
    type: "recurring",
    billing_scheme: "per_unit",
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
    product: { id: "prod_studio", livemode: false, active: true },
  };
  const now = Math.floor(Date.now() / 1000);
  let returns: object[] = [];
  let charge: object = {};
  const keys = new Set<string>();
  const api = {
    refunds: {
      list: async function* () {
        yield* returns;
      },
    },
    charges: { retrieve: async () => charge },
    prices: {
      retrieve: async (id: string) => {
        assert.equal(id, price.id);
        return price;
      },
    },
    billingPortal: {
      sessions: {
        create: async () => ({ url: "https://billing.stripe.com/portal" }),
      },
    },
    customers: {
      create: async ({ metadata }: { metadata: { workspace_id: string } }) => ({
        id: "cus_" + metadata.workspace_id,
      }),
    },
    subscriptions: {
      retrieve: async () => assert.fail("Unexpected subscription lookup"),
      list: async () => ({ has_more: false, data: [] }),
    },
    checkout: {
      sessions: {
        create: async (
          params: Stripe.Checkout.SessionCreateParams,
          opts: Stripe.RequestOptions,
        ) => {
          assert.equal(params.mode, "payment");
          assert.equal(params.discounts, undefined);
          assert.equal(params.allow_promotion_codes, undefined);
          assert.equal(params.subscription_data, undefined);
          assert.equal(
            params.payment_intent_data?.setup_future_usage,
            undefined,
          );
          assert.equal(params.metadata?.plan, "STUDIO_PASS");
          assert.equal(params.invoice_creation?.enabled, true);
          assert.deepEqual(
            params.invoice_creation?.invoice_data?.metadata,
            params.metadata,
          );
          assert.equal(params.custom_text, undefined);
          assert.equal(params.allowed_payment_method_types, undefined);
          assert.equal(params.line_items?.length, 1);
          assert.equal(params.line_items?.[0].quantity, 1);
          assert.equal(params.line_items?.[0].price, undefined);
          assert.deepEqual(params.line_items?.[0].price_data, {
            product: price.product.id,
            currency: "usd",
            unit_amount: 100,
          });
          assert.ok(opts.idempotencyKey);
          assert.ok(!keys.has(opts.idempotencyKey));
          keys.add(opts.idempotencyKey);
          assert.ok(!JSON.stringify([params, opts]).includes(code));
          const id = "cs_test_" + ++creates;
          const session = {
            ...params,
            id,
            object: "checkout.session",
            created: now - 180,
            status: "open",
            payment_status: "unpaid",
            livemode: false,
            amount_total: 100,
            amount_subtotal: 100,
            currency: "usd",
            url: "https://checkout.stripe.com/c/pay/" + id,
          } as unknown as Stripe.Checkout.Session;
          sessions.set(id, session);
          return session;
        },
        retrieve: async (id: string) => sessions.get(id),
      },
    },
  } as unknown as Stripe;
  const buy = (o: typeof a, c: string = code) =>
    privateCheckout(o.person.id, o.id, c, api);
  delete process.env.DAN_CHECKOUT_PASSCODE;
  assert.equal(privateCheckoutEnabled(), false);
  assert.deepEqual(await buy(a), { error: "offline" });
  process.env.DAN_CHECKOUT_PASSCODE = code;
  assert.ok(privateCheckoutEnabled());
  await assert.rejects(privateCheckout(b.person.id, a.id, code, api));
  assert.deepEqual(await buy(unverified), { error: "owner" });
  for (let i = 0; i < 5; i++)
    assert.deepEqual(await buy(wrong, "wrong"), { error: "denied" });
  assert.deepEqual(await buy(wrong), { error: "limit" });
  assert.equal(creates, 0);
  const offline = {
    ...api,
    checkout: {
      sessions: {
        create: async () => {
          throw Error("provider unavailable");
        },
      },
    },
  } as unknown as Stripe;
  await assert.rejects(
    privateCheckout(outage.person.id, outage.id, code, offline),
    /provider unavailable/,
  );
  assert.equal(
    (await billing(outage.person.id, outage.id)).intro_session,
    null,
  );
  price.unit_amount = 19900;
  assert.deepEqual(await buy(outage), { error: "offline" });
  price.unit_amount = 9900;
  assert.equal(creates, 0);
  const results = await Promise.all([buy(a), buy(b)]);
  assert.equal(
    creates,
    1,
    "Only the reserved workspace opens a Stripe session",
  );
  assert.equal(results.filter((r) => "url" in r).length, 1);
  assert.equal(
    results.filter((r) => "error" in r && r.error === "claimed").length,
    1,
  );
  const winner = "url" in results[0] ? a : b;
  const loser = winner === a ? b : a;
  const id = winner.id,
    user = winner.person.id;
  const account = () => billing(user, id);
  const prices = content(user, id);
  const first = sessions.get((await account()).intro_session!)!;
  assert.deepEqual(await buy(winner), { url: first.url });
  assert.equal((await account()).intro_subscription, null);
  assert.equal((await prices.ledger()).balance, 0);
  first.status = "expired";
  const next = await buy(winner);
  assert.ok("url" in next && next.url !== first.url);
  const active = sessions.get((await account()).intro_session!)!;
  const paid = {
    ...active,
    payment_status: "paid",
    status: "complete",
    subscription: null,
    payment_intent: "pi_" + id,
    invoice: "in_" + id,
    url: null,
  };
  const taxed = {
    ...active,
    amount_total: 108,
    total_details: { amount_discount: 0, amount_tax: 8, amount_shipping: 0 },
  };
  assert.ok(passMatches(taxed, id, String(active.customer)));
  assert.equal(
    passMatches({ ...taxed, amount_total: 109 }, id, String(active.customer)),
    false,
  );

  const makeEvent = (overrides: object = {}) =>
    ({
      id: "evt_" + randomUUID(),
      livemode: false,
      type: "checkout.session.completed",
      created: now,
      data: { object: { ...paid, ...overrides } },
    }) as unknown as Stripe.Event;
  const send = async (event: Stripe.Event, signed = true) => {
    const payload = JSON.stringify(event);
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: signed ? secret : "bad",
    });
    const request = new Request(
      "https://studio.example.test/api/webhooks/stripe",
      {
        method: "POST",
        body: payload,
        headers: { "stripe-signature": signature },
      },
    );
    return (await receive(request, false, (e) => billingEvent(e, api))).status;
  };
  assert.equal(await send(makeEvent(), false), 400);

  for (const diff of [
    { amount_total: 0 },
    { amount_subtotal: 150 },
    { currency: "eur" },
    { payment_status: "unpaid" },
    { subscription: "sub_invalid" },
    { mode: "subscription" },
    { payment_intent: null },
    { discounts: [{ coupon: "unexpected" }] },
    { livemode: true },
    { amount_total: 9900 },
    { amount_total: 108 },
    { status: "open" },
    { id: first.id },
    { metadata: {} },
    { client_reference_id: loser.id },
    { customer: "cus_" + loser.id },
  ])
    assert.equal(await send(makeEvent(diff)), 200);
  assert.equal((await account()).intro_subscription, null);
  assert.equal((await account()).subscription, null);
  assert.equal((await account()).intro_payment, null);
  assert.equal(await prices.balance(), 0);
  assert.equal(await purchasePlan(user, id, "STUDIO_MONTH", api), undefined);
  Object.assign(active, paid);
  assert.deepEqual(await buy(winner), { error: "pending" });
  const invoice = (amount: number, ref = paid.invoice) =>
    ({
      ...makeEvent(),
      type: "invoice.paid",
      data: {
        object: {
          id: ref,
          object: "invoice",
          status: "paid",
          amount_paid: amount,
          currency: "usd",
          customer: active.customer,
          metadata: active.metadata,
        },
      },
    }) as unknown as Stripe.Event;
  assert.equal(await send(invoice(9900)), 200);
  assert.equal(await send(invoice(100, "in_other")), 200);
  assert.equal((await account()).intro_payment, null);
  const event = makeEvent();
  assert.deepEqual(
    await Promise.all([
      send(event),
      send(event),
      send(invoice(100)),
      send(makeEvent()),
      send({
        ...makeEvent(),
        type: "checkout.session.async_payment_succeeded",
      } as Stripe.Event),
    ]),
    [200, 200, 200, 200, 200],
  );
  const result = await account();
  assert.equal(result.intro_payment, paid.payment_intent);
  assert.equal(result.subscription, null);
  assert.equal(result.intro_subscription, null);
  assert.equal(result.plan, "STUDIO_PASS");
  assert.equal(result.status, "paid");
  const expected = new Date(now * 1000);
  const day = expected.getUTCDate();
  expected.setUTCMonth(expected.getUTCMonth() + 2, 0);
  expected.setUTCDate(Math.min(day, expected.getUTCDate()));
  assert.equal(new Date(result.valid_until!).getTime(), expected.getTime());
  assert.ok(activePass(result, expected.getTime() - 1));
  assert.ok(!activePass(result, expected.getTime()));
  assert.equal(await send({ ...makeEvent(), created: now + 86400 }), 200);
  assert.equal(
    new Date((await account()).valid_until!).getTime(),
    expected.getTime(),
  );
  const limits = await workspaceLimits(user, id);
  assert.ok("name" in limits && limits.name === "Studio");
  assert.equal(await prices.balance(), 300);
  assert.equal(await purchasePlan(user, id, "manage", api), undefined);
  assert.equal(await purchasePlan(user, id, "STUDIO_MONTH", api), undefined);
  assert.deepEqual(await buy(loser), { error: "claimed" });
  assert.deepEqual(
    (
      await root.query(
        "select amount,currency,kind from sales where workspace_id=$1",
        [id],
      )
    ).rows,
    [{ amount: 100, currency: "usd", kind: "STUDIO_PASS" }],
  );
  await root.query(
    "update accounts_billing set valid_until=now()-interval '1 second' where workspace_id=$1",
    [id],
  );
  assert.equal("name" in (await workspaceLimits(user, id)), false);
  assert.deepEqual(await buy(winner), { error: "claimed" });
  assert.equal(await send(makeEvent()), 200);
  assert.equal("name" in (await workspaceLimits(user, id)), false);
  assert.equal(await prices.balance(), 300);
  assert.equal(creates, 2);

  const asEvent = (type: string, obj: object) =>
    ({
      ...makeEvent(),
      type,
      data: { object: obj },
    }) as unknown as Stripe.Event;
  const releaseFixture = async () => {
    // Each subtest owns the entire local, single-use invitation.
    await root.query(
      "delete from stripe_events where workspace_id=any($1::uuid[]) and event like 'invitation:%'",
      [
        ids.length
          ? (
              await root.query(
                "select id from workspaces where created_by=any($1::uuid[])",
                [ids],
              )
            ).rows.map((x) => x.id)
          : [],
      ],
    );
  };
  const fixture = async () => {
    await releaseFixture();
    const owner = await make();
    assert.ok("url" in (await buy(owner)));
    const wid = owner.id,
      uid = owner.person.id;
    const state = () => billing(uid, wid);
    const session = sessions.get((await state()).intro_session!)!;
    const intent = "pi_" + wid,
      customer = session.customer,
      chargeId = "ch_" + wid;
    const item = {
      object: "charge",
      id: chargeId,
      customer,
      livemode: false,
      paid: true,
      payment_intent: intent,
      currency: "usd",
      amount: 100,
      amount_refunded: 100,
      refunded: true,
    };
    const refund = {
      object: "refund",
      charge: chargeId,
      id: "re_" + wid,
      payment_intent: intent,
      currency: "usd",
      status: "succeeded",
      amount: 100,
    };
    returns = [refund];
    charge = item;
    Object.assign(session, {
      payment_status: "paid",
      status: "complete",
      payment_intent: intent,
      invoice: "in_" + wid,
      url: null,
    });
    const payment = asEvent("checkout.session.completed", session);
    return {
      owner,
      wid,
      uid,
      session,
      state,
      item,
      refund,
      payment,
      credits: content(uid, wid),
    };
  };
  await t.test(
    "Full refund stops access once, preserving spent and separately purchased credits",
    async () => {
      const { wid, session, state, item, refund, payment, credits, uid } =
        await fixture();
      assert.equal(await send(payment), 200);
      const refundEvent = (diff: object = {}) =>
        asEvent("charge.refunded", { ...item, ...diff });
      assert.equal(await send(refundEvent(), false), 400);
      for (const diff of [
        { refunded: false, amount_refunded: 20 },
        { payment_intent: "pi_other" },
        { customer: "cus_" + loser.id },
        { currency: "eur" },
        { amount: 150, amount_refunded: 150 },
      ]) {
        assert.equal(await send(refundEvent(diff)), 200);
      }
      returns = [{ ...refund, status: "pending" }];
      assert.equal(await send(refundEvent()), 200);
      assert.ok(activePass(await state()));
      await root.query(
        "insert into credit_events(workspace_id,job,kind,amount) values ($1,gen_random_uuid(),'spend',-42),($1,gen_random_uuid(),'separate pack',70)",
        [wid],
      );
      returns = [refund];
      assert.deepEqual(
        await Promise.all([
          send(refundEvent()),
          send(asEvent("refund.updated", refund)),
          send(refundEvent()),
        ]),
        [200, 200, 200],
      );
      assert.equal((await state()).status, "refunded");
      assert.equal(await credits.balance(), 70);
      assert.equal("name" in (await workspaceLimits(uid, wid)), false);
      await send(asEvent("checkout.session.completed", session));
      assert.equal((await state()).status, "refunded");
      assert.equal(await credits.balance(), 70);
    },
  );
  await t.test(
    "Refund arriving before payment cannot grant access on later delivery",
    async () => {
      const { item, state, payment, credits, owner } = await fixture();
      assert.equal(await send(asEvent("charge.refunded", item)), 200);
      assert.equal(await send(payment), 200);
      assert.equal((await state()).status, "refunded");
      assert.equal(await credits.balance(), 0);
      assert.deepEqual(await buy(owner), { error: "claimed" });
    },
  );
  await t.test(
    "Refund leaves a subsequent subscription unchanged",
    async () => {
      const { item, wid, state, payment } = await fixture();
      assert.equal(await send(payment), 200);
      await root.query(
        "update accounts_billing set subscription='sub_new',plan='PRO_MONTH',status='active' where workspace_id=$1",
        [wid],
      );
      assert.equal(await send(asEvent("charge.refunded", item)), 200);
      assert.equal((await state()).subscription, "sub_new");
      assert.equal((await state()).status, "active");
      assert.equal((await state()).plan, "PRO_MONTH");
    },
  );
  await t.test(
    "Expired or failed sessions release only their own hold and use fresh Stripe keys",
    async () => {
      const { owner, session, state } = await fixture();
      const fail = (type: string, status: string, sid: string) =>
        asEvent(type, {
          ...session,
          status,
          payment_status: "unpaid",
          id: sid,
        });
      const expired = fail("checkout.session.expired", "expired", session.id);
      assert.equal(await send(expired), 200);
      assert.equal((await state()).intro_session, null);
      assert.ok("url" in (await buy(owner)));
      const retry = (await state()).intro_session!;
      assert.equal(await send(expired), 200);
      assert.equal((await state()).intro_session, retry);
      assert.equal(
        await send(
          fail("checkout.session.async_payment_failed", "complete", retry),
        ),
        200,
      );
      assert.equal((await state()).intro_session, null);
      assert.ok("url" in (await buy(owner)));
    },
  );
  await t.test(
    "Recovery confirms Stripe invoice, charge and owner and preserves settlement date",
    async () => {
      const { uid, wid, state, session, credits, item, payment } =
        await fixture();
      const customer = session.customer;
      const cleared = { ...item, refunded: false, amount_refunded: 0 };
      const intent = {
        id: item.payment_intent,
        status: "succeeded",
        customer,
        amount_received: 100,
        livemode: false,
        currency: "usd",
        latest_charge: cleared,
      };
      const invoice = {
        id: session.invoice,
        status: "paid",
        livemode: false,
        currency: "usd",
        customer,
        amount_paid: 100,
        status_transitions: { paid_at: now - 90 },
      };
      const recover = () => recoverPass(uid, wid, api);
      await assert.rejects(recoverPass(loser.person.id, wid, api));
      for (const bad of [
        { invoice: { ...invoice, amount_paid: 9900 } },
        { invoice: { ...invoice, customer: "wrong" } },
        { payment_intent: { ...intent, status: "processing" } },
        {
          payment_intent: {
            ...intent,
            latest_charge: { ...cleared, paid: false },
          },
        },
      ]) {
        Object.assign(session, { payment_intent: intent, invoice, ...bad });
        assert.equal(await recover(), "pending");
      }
      assert.equal((await state()).intro_payment, null);
      Object.assign(session, { payment_intent: intent, invoice });
      assert.equal(await recover(), "refresh");
      const before = await state();
      assert.ok(activePass(before));
      const expected = (
        await root.query(
          "select ((to_timestamp($1) at time zone 'UTC') + interval '1 month') at time zone 'UTC' as expiry",
          [now - 90],
        )
      ).rows[0].expiry;
      assert.equal(new Date(before.valid_until!).getTime(), expected.getTime());
      assert.equal(await send(payment), 200);
      assert.equal(await credits.balance(), 300);
      assert.equal(
        new Date((await state()).valid_until!).getTime(),
        expected.getTime(),
      );
    },
  );

  await t.test(
    "Guests pay without a login, then verify the invited address to access the paid workspace",
    async () => {
      await releaseFixture();
      const email = randomUUID() + "@example.test";
      Object.assign(process.env, {
        STUDIO_ACCESS: "invite",
        STUDIO_INVITE_EMAILS: email + "," + a.person.email,
        EMAIL_FROM: "test@example.test",
        RESEND_API_KEY: "mock",
        EMAIL_DOMAIN_VERIFIED: "true",
        AUTH_SECRET: randomUUID(),
      });
      let customer: Stripe.Customer | undefined;
      const guestApi = {
        ...api,
        customers: {
          create: async (params: Stripe.CustomerCreateParams) => {
            assert.equal(params.email, email);
            customer = {
              ...params,
              id: "cus_" + (params.metadata as Stripe.Metadata).workspace_id,
            } as unknown as Stripe.Customer;
            return customer;
          },
          retrieve: async (id: string) =>
            customer?.id === id ? customer : { id, metadata: {} },
        },
      } as unknown as Stripe;
      const buyGuest = (address = email, pass: string = code) =>
        guestCheckout(address, pass, guestApi);
      const lookup = async () =>
        (
          await root.query(
            "select id,email_verified from users where email=$1",
            [email],
          )
        ).rows;
      assert.deepEqual(await buyGuest(email, "bad"), { error: "denied" });
      assert.deepEqual(await buyGuest("outsider@example.test"), {
        error: "invite",
      });
      assert.deepEqual(await lookup(), []);
      assert.equal(customer, undefined);
      const first = await buyGuest("  " + email.toUpperCase() + " ");
      assert.ok("url" in first);
      const [record] = await lookup();
      ids.push(record.id);
      assert.equal(record.email_verified, null);
      const wid = customer!.metadata.workspace_id;
      const state = () => billing(record.id, wid);
      const session = sessions.get((await state()).intro_session!)!;
      assert.equal(first.url, session.url);
      assert.equal(session.customer, customer!.id);
      assert.deepEqual(await buyGuest(), first);
      assert.equal((await lookup()).length, 1);
      assert.equal(activePass(await state()), false);
      assert.equal(
        (
          await root.query("select 1 from sessions where user_id=$1", [
            record.id,
          ])
        ).rowCount,
        0,
      );
      const obj = {
        ...session,
        payment_intent: "pi_" + wid,
        payment_status: "paid",
        status: "complete",
        invoice: "in_" + wid,
        url: null,
      };
      const event = asEvent("checkout.session.completed", obj);
      assert.equal(await send(event, false), 400);
      assert.equal(activePass(await state()), false);
      assert.equal(await send(event), 200);
      assert.equal(await send(event), 200);
      assert.equal(activePass(await state()), true);
      assert.equal((await lookup())[0].email_verified, null);
      assert.equal(await content(record.id, wid).balance(), 300);
      assert.deepEqual(await buyGuest(), { error: "claimed" });
      const host = "studio.example.test",
        username = "dan" + randomUUID().slice(0, 8),
        password = randomUUID();
      assert.equal(
        await setPassword(host, email, username, password, { token: code }),
        false,
      );
      const token = await issuePasswordLink(host, email);
      assert.ok(await setPassword(host, email, username, password, { token }));
      assert.ok(await passwordSession(host, email, password));
      assert.equal(activePass(await state()), true);
      assert.equal(await content(record.id, wid).balance(), 300);
    },
  );

  await t.test(
    "One private invoice, no payment credentials, then a verified, single-use claim",
    async () => {
      await releaseFixture();
      const token = randomBytes(32).toString("hex");
      process.env.DAN_PAYMENT_LINK_HASH = digest(token);
      const verified = await make();
      const owner = { user: verified.person.id, workspace: verified.id };
      const url = "https://invoice.stripe.com/i/test";
      let drafts = 0;
      const customer = "cus_" + randomUUID();
      const intent = "pi_" + randomUUID();
      const charge = {
        id: "ch_" + randomUUID(),
        payment_intent: intent,
        livemode: false,
        paid: true,
        captured: true,
        customer,
        currency: "usd",
        amount: 100,
        amount_refunded: 0,
        refunded: false,
      };
      const bill = {
        id: "in_" + randomUUID(),
        object: "invoice",
        customer,
        created: now - 1,
        metadata: {},
        status: "draft",
        amount_due: 100,
        total: 100,
        subtotal: 100,
        amount_paid: 0,
        amount_remaining: 100,
        currency: "usd",
        livemode: false,
        auto_advance: false,
        lines: { has_more: false, data: [] as { amount: number }[] },
        hosted_invoice_url: url,
        status_transitions: { paid_at: now },
        payments: {
          data: [
            {
              status: "paid",
              amount_paid: 100,
              payment: { payment_intent: intent },
            },
          ],
        },
      };
      const provider = {
        ...api,
        customers: {
          create: async (params: Stripe.CustomerCreateParams) => {
            assert.equal(params.email, undefined);
            assert.equal(params.payment_method, undefined);
            return { ...params, id: customer, livemode: false };
          },
        },
        invoices: {
          create: async (params: Stripe.InvoiceCreateParams) => {
            assert.equal(params.auto_advance, false);
            assert.equal(params.customer, customer);
            assert.deepEqual(params.payment_settings?.payment_method_types, [
              "card",
            ]);
            assert.equal(JSON.stringify(params).includes(token), false);
            drafts++;
            bill.metadata = params.metadata!;
            return bill;
          },
          retrieve: async () => bill,
          finalizeInvoice: async (
            id: string,
            params: { auto_advance: boolean },
          ) => {
            assert.equal(id, bill.id);
            assert.equal(params.auto_advance, false);
            bill.status = "open";
            return bill;
          },
        },
        invoiceItems: {
          create: async (params: Stripe.InvoiceItemCreateParams) => {
            assert.equal(params.amount, 100);
            assert.equal(params.currency, "usd");
            bill.lines.data.push({ amount: 100 });
          },
        },
        paymentIntents: {
          retrieve: async () => ({
            id: intent,
            customer,
            latest_charge: charge,
            amount_received: 100,
            livemode: false,
            status: "succeeded",
            currency: "usd",
          }),
        },
      } as unknown as Stripe;
      const pay = () => invoicePayment(token, undefined, provider);
      assert.deepEqual(
        await invoicePayment("f".repeat(64), undefined, provider),
        { error: "link" },
      );
      assert.deepEqual(
        await invoicePayment(token, undefined, provider, false),
        { error: "pending" },
      );
      assert.equal(drafts, 0);
      try {
        assert.deepEqual(await pay(), { url });
      } finally {
        const result = await root.query(
          "select id from users where email='ledger:studio_private_invoice_v1'",
        );
        if (result.rows[0]) ids.push(result.rows[0].id);
      }
      assert.deepEqual(await pay(), { url });
      assert.equal(drafts, 1);
      assert.deepEqual(await invoicePayment(token, owner, provider), {
        error: "pending",
      });
      bill.status = "paid";
      bill.amount_paid = 100;
      bill.amount_remaining = 0;
      assert.equal(await send(asEvent("invoice.paid", bill)), 200);
      assert.equal(
        activePass(await billing(owner.user, owner.workspace)),
        false,
      );
      assert.deepEqual(await pay(), { error: "paid" });
      charge.refunded = true;
      assert.deepEqual(await invoicePayment(token, owner, provider), {
        error: "refunded",
      });
      charge.refunded = false;
      assert.deepEqual(
        await invoicePayment(
          token,
          { user: unverified.person.id, workspace: unverified.id },
          provider,
        ),
        { error: "owner" },
      );
      const claims = await Promise.all([
        invoicePayment(token, owner, provider),
        invoicePayment(token, owner, provider),
      ]);
      assert.equal(claims.filter((x) => "active" in x).length, 1);
      assert.deepEqual(await pay(), { error: "claimed" });
      assert.equal(
        activePass(await billing(owner.user, owner.workspace)),
        true,
      );
      const credits = content(owner.user, owner.workspace);
      assert.equal(await credits.balance(), 300);
      returns = [
        {
          charge: charge.id,
          payment_intent: intent,
          currency: "usd",
          status: "succeeded",
          amount: 100,
        },
      ];
      assert.equal(
        await send(
          asEvent("charge.refunded", {
            ...charge,
            amount_refunded: 100,
            refunded: true,
          }),
        ),
        200,
      );
      assert.equal(
        activePass(await billing(owner.user, owner.workspace)),
        false,
      );
      assert.equal(await credits.balance(), 0);
    },
  );
});
