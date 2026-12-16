import { readOrigin, readNewsletter } from "./origin";
import { reportFailure } from "../failures";
import Stripe from "stripe";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { resolve } from "./store";
import { digest, scopedDb } from "../db/scoped";
import { deliveryReady, proof } from "./mail";
export function stripe() {
  if (
    !process.env.STRIPE_SECRET_KEY ||
    !/^(sk|rk)_(test|live)_/.test(process.env.STRIPE_SECRET_KEY) ||
    process.env.STRIPE_ENABLED !== "true" ||
    !process.env.APP_URL?.startsWith("https://")
  )
    return;
  return new Stripe(process.env.STRIPE_SECRET_KEY, {
    timeout: 12000,
    maxNetworkRetries: 1,
  });
}
export function canSell() {
  return !!(
    stripe() &&
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET &&
    deliveryReady()
  );
}
export async function onboarding(user: string, id: string, api = stripe()) {
  if (!api) return;
  const { run } = scopedDb(user, id);
  let account = await run(async (tx, role) => {
    if (role !== "owner") throw Error("Owner only");
    const [p] = (
      await tx.execute<{ account: string }>(
        sql`select account from shops where workspace_id=${id}`,
      )
    ).rows;
    if (!p) throw Error("Save your page first");
    return p.account;
  });
  if (!account) {
    const a = await api.accounts.create(
      {
        type: "express",
        metadata: { workspace_id: id },
        capabilities: {
          card_payments: { requested: true },
          transfers: { requested: true },
        },
      },
      { idempotencyKey: "shop-" + id },
    );
    account = a.id;
    await run((tx) =>
      tx.execute(
        sql`update shops set account=${account} where workspace_id=${id} and account is null`,
      ),
    );
  }
  const back = process.env.APP_URL + "/store";
  return (
    await api.accountLinks.create({
      account,
      refresh_url: back,
      return_url: back,
      type: "account_onboarding",
    })
  ).url;
}
export async function checkout(
  handle: string,
  file: string,
  api = stripe(),
  partner = "",
  origin?: unknown,
) {
  if (!api || !deliveryReady() || !z.uuid().safeParse(file).success) return;
  const s = await resolve("public", handle);
  if (!s) return;
  const w = s.id;
  const post = readOrigin(w, origin),
    letter = readNewsletter(w, origin);
  const order = await s.run(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${w},41))`,
    );
    return (
      await tx.execute<{
        id: string;
        label: string;
        amount: number;
        currency: string;
        account: string;
      }>(sql`insert into purchases(workspace_id,file_id,label,amount,currency,account,origin_post,newsletter,edition)
 select s.workspace_id,f.id,o.name,o.price,o.currency,s.account,
 (select p.id from post_results p where p.workspace_id=s.workspace_id and p.id=${post}::uuid and p.published<=now()),
 (select c.id from campaigns c where c.workspace_id=s.workspace_id and c.id=${letter?.id ?? null}::uuid and c.scheduled<=now()),${letter?.variant ?? null}
 from shops s join product_files f using(workspace_id) join offers o on o.workspace_id=s.workspace_id and o.id=f.offer_id
 where s.workspace_id=${w} and s.published and s.handle=${handle} and s.ready and s.account is not null and f.id=${file} and f.active and not o.archived and o.price between 50 and 99999999 and
 (select count(*) from purchases where workspace_id=${w} and created_at>now()-interval '1 minute')<60
 returning id,label,amount,currency,account`)
    ).rows[0];
  });
  if (!order) return;
  const bps = z.coerce
    .number()
    .int()
    .min(0)
    .max(10000)
    .parse(process.env.PLATFORM_FEE_BPS || 0);
  const session = await api.checkout.sessions.create(
    {
      mode: "payment",
      client_reference_id: w,
      metadata: {
        order_id: order.id,
        workspace_id: w,
        affiliate_code: partner,
      },
      payment_intent_data: {
        application_fee_amount: Math.floor((order.amount * bps) / 10000),
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: order.currency.toLowerCase(),
            unit_amount: order.amount,
            product_data: { name: order.label },
          },
        },
      ],
      success_url: process.env.APP_URL + "/s/thanks",
      cancel_url: process.env.APP_URL + "/s/" + handle,
    },
    { stripeAccount: order.account, idempotencyKey: order.id },
  );
  await s.run((tx) =>
    tx.execute(
      sql`update purchases set session=${session.id} where id=${order.id}`,
    ),
  );
  return session.url;
}
export async function connectEvent(event: Stripe.Event) {
  const account = event.account;
  if (!account) return;
  const s = await resolve("account", account);
  if (!s) return;
  const w = s.id;
  return s.run(async (tx) => {
    if (
      !(
        await tx.execute(
          sql`insert into stripe_events(event,workspace_id) values(${event.id},${w}) on conflict do nothing`,
        )
      ).rowCount
    )
      return;
    if (event.type === "account.updated") {
      const a = event.data.object;
      if (a.id === account)
        await tx.execute(
          sql`update shops set ready=${!!(a.charges_enabled && a.payouts_enabled)} where account=${account}`,
        );
      return;
    }
    if (
      event.type === "charge.refunded" ||
      event.type === "charge.dispute.created"
    ) {
      const payment = event.data.object.payment_intent;
      if (typeof payment === "string") {
        const blocked = "blocked:" + account + ":" + payment;
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${blocked},39))`,
        );
        await tx.execute(
          sql`insert into stripe_events(event,workspace_id) values(${blocked},${w}) on conflict do nothing`,
        );
        await tx.execute(
          sql`update purchases set revoked_at=now(),token_hash=null where payment=${payment} and account=${account}`,
        );
      }
      return;
    }
    if (
      event.type !== "checkout.session.completed" &&
      event.type !== "checkout.session.async_payment_succeeded"
    )
      return;
    const data = event.data.object,
      target = data.metadata?.order_id,
      email = z
        .email()
        .max(254)
        .toLowerCase()
        .safeParse(data.customer_details?.email);
    if (
      data.mode !== "payment" ||
      data.payment_status !== "paid" ||
      data.metadata?.workspace_id !== w ||
      !target ||
      !z.uuid().safeParse(target).success ||
      !email.success ||
      typeof data.payment_intent !== "string"
    )
      return;
    const blocked = "blocked:" + account + ":" + data.payment_intent;
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${blocked},39))`,
    );
    if (
      (
        await tx.execute(
          sql`select 1 from stripe_events where event=${blocked}`,
        )
      ).rowCount
    )
      return;
    const token = digest(proof("download", w, target));
    const paid = await tx.execute(
      sql`update purchases set paid_at=now(),email=${email.data},payment=${data.payment_intent},token_hash=${token},expires=now()+interval '7 days' where workspace_id=${w} and id=${target} and session=${data.id} and account=${account} and amount=${data.amount_total} and currency=${data.currency?.toUpperCase() || ""} and paid_at is null and revoked_at is null`,
    );
    if (!paid.rowCount) return;
    await tx.execute(
      sql`insert into mail_jobs(workspace_id,target,email,kind) values(${w},${target},${email.data},'receipt')`,
    );
    await tx.execute(
      sql`insert into sales(workspace_id,object_id,amount,currency,kind,affiliate) values(${w},${data.id},${data.amount_total},${data.currency},'store',${data.metadata.affiliate_code || null})`,
    );
    return true;
  });
}
export async function receive(
  req: Request,
  connect: boolean,
  handler: (event: Stripe.Event) => Promise<unknown>,
) {
  const api = stripe(),
    secret = connect
      ? process.env.STRIPE_CONNECT_WEBHOOK_SECRET
      : process.env.STRIPE_WEBHOOK_SECRET;
  if (!api || !secret) return new Response(null, { status: 503 });
  let event: Stripe.Event;
  try {
    const reader = req.body?.getReader();
    if (!reader) throw Error();
    let size = 0;
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > 512000) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      chunks.push(Buffer.from(value));
    }
    event = api.webhooks.constructEvent(
      Buffer.concat(chunks),
      req.headers.get("stripe-signature") || "",
      secret,
    );
    if (
      event.livemode !==
        /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY!) ||
      !!event.account !== connect
    )
      throw Error();
  } catch {
    return new Response(null, { status: 400 });
  }
  try {
    await handler(event);
    return new Response(null, { status: 200 });
  } catch (failure) {
    reportFailure("webhook.payment", failure);
    return new Response(null, { status: 503 });
  }
}
