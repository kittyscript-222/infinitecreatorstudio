import { tierFor, monthlyPlans, monthlyLabel } from "../pricing";
import { elitePlans, elitePlan } from "../agency";
import type Stripe from "stripe";
import { sql } from "drizzle-orm";
import { stripe } from "./payments";
import { resolve } from "./store";
import { scopedDb } from "../db/scoped";
export function plans() {
  const choices = Object.entries({
    STUDIO_MONTH: monthlyLabel("STUDIO_MONTH"),
    STUDIO_YEAR: "Studio · annual",
    PRO_MONTH: monthlyLabel("PRO_MONTH"),
    PRO_YEAR: "Pro · annual",
    ELITE_MONTH: elitePlans.ELITE_MONTH.label,
    ELITE_YEAR: elitePlans.ELITE_YEAR.label,
    CREDITS_SMALL: "Small credit pack",
    CREDITS_LARGE: "Large credit pack",
  }).map(([key, name]) => {
    const pack = key.startsWith("CREDITS"),
      credits = pack
        ? Number(process.env[key.split("_")[1] + "_PACK_CREDITS"])
        : (tierFor(key)?.credits ?? 0) * (key.endsWith("_YEAR") ? 12 : 1);
    const price = process.env["STRIPE_PRICE_" + key];
    return {
      key,
      name,
      price,
      pack,
      credits,
      configured:
        !!price &&
        /^price_[a-zA-Z0-9_]+$/.test(price) &&
        Number.isSafeInteger(credits) &&
        credits > 0 &&
        credits <= 1000000,
    };
  });
  return choices.map((plan) => ({
    ...plan,
    configured:
      plan.configured &&
      choices.filter((other) => other.price === plan.price).length === 1,
  }));
}

export function matchesPrice(key: string, price: Stripe.Price) {
  const plan = plans().find((p) => p.key === key && p.configured);
  return !!plan && plan.price === price.id && matchesTerms(key, price);
}
export function matchesTerms(key: string, price: Stripe.Price) {
  if (
    !price.active ||
    price.billing_scheme !== "per_unit" ||
    price.transform_quantity ||
    !Number.isSafeInteger(price.unit_amount) ||
    (price.unit_amount ?? 0) <= 0 ||
    (price.unit_amount_decimal != null &&
      Number(price.unit_amount_decimal) !== price.unit_amount)
  )
    return false;
  if (key === "CREDITS_SMALL" || key === "CREDITS_LARGE")
    return price.type === "one_time" && !price.recurring;
  const elite = elitePlan(key);
  if (elite && (price.currency !== "usd" || price.unit_amount !== elite.cents))
    return false;
  const monthly = key.endsWith("_MONTH");
  return (
    price.type === "recurring" &&
    price.recurring?.interval === (monthly ? "month" : "year") &&
    price.recurring.interval_count === 1 &&
    price.recurring.usage_type === "licensed" &&
    (!!elite ||
      !monthly ||
      (price.currency === "usd" &&
        (key === "STUDIO_MONTH" || key === "PRO_MONTH") &&
        price.unit_amount === monthlyPlans[key].dollars * 100))
  );
}

type Billing = {
  customer: string | null;
  subscription: string | null;
  plan: string | null;
  status: string;
  valid_until: Date | null;
};
export async function billing(user: string, id: string) {
  return scopedDb(user, id).run(
    async (tx) =>
      (
        await tx.execute<Billing>(
          sql`select customer,subscription,plan,status,valid_until from accounts_billing where workspace_id=${id}`,
        )
      ).rows[0],
  );
}
export async function purchasePlan(
  user: string,
  id: string,
  key: string,
  api = stripe(),
  partner = "",
) {
  if (!api || !process.env.STRIPE_WEBHOOK_SECRET) return;
  const { run } = scopedDb(user, id);
  const info = await run(async (tx, role) => {
    if (role !== "owner") throw Error("Owner required");
    await tx.execute(
      sql`insert into accounts_billing(workspace_id) values(${id}) on conflict do nothing`,
    );
    return (
      await tx.execute<Billing>(
        sql`select * from accounts_billing where workspace_id=${id}`,
      )
    ).rows[0];
  });
  const back = process.env.APP_URL + "/billing";
  if (key === "manage" && info.customer)
    return (
      await api.billingPortal.sessions.create({
        customer: info.customer,
        return_url: back,
      })
    ).url;
  const plan = plans().find((p) => p.key === key && p.configured);
  // Verify the actual provider price before creating a customer or taking a checkout lock.
  if (!plan?.price || !matchesPrice(key, await api.prices.retrieve(plan.price)))
    return;
  const metadata = { workspace_id: id, plan: key, affiliate_code: partner };
  let customer = info.customer;
  if (!customer) {
    const c = await api.customers.create(
      { metadata: { workspace_id: id } },
      { idempotencyKey: "customer-" + id },
    );
    customer = c.id;
    await run((tx) =>
      tx.execute(
        sql`update accounts_billing set customer=${c.id} where workspace_id=${id} and customer is null`,
      ),
    );
  }
  if (
    !plan.pack &&
    !(
      await run((tx) =>
        tx.execute(
          sql`update accounts_billing set checkout_until=now()+interval '32 minutes' where workspace_id=${id} and status in ('inactive','canceled','incomplete_expired') and (checkout_until is null or checkout_until<now())`,
        ),
      )
    ).rowCount
  )
    return;
  const session = await api.checkout.sessions.create({
    customer,
    metadata,
    client_reference_id: id,
    line_items: [{ price: plan.price, quantity: 1 }],
    success_url: back,
    cancel_url: back,
    expires_at: Math.floor(Date.now() / 1000) + 1860,
    ...(plan.pack
      ? {
          mode: "payment",
          invoice_creation: { enabled: true, invoice_data: { metadata } },
        }
      : {
          mode: "subscription",
          subscription_data: {
            metadata,
            ...(!info.subscription ? { trial_period_days: 7 } : {}),
          },
        }),
  });
  return session.url;
}
export async function billingEvent(event: Stripe.Event, api = stripe()) {
  if (!api) return;
  if (
    event.type !== "invoice.paid" &&
    event.type !== "invoice.payment_failed" &&
    event.type !== "customer.subscription.updated" &&
    event.type !== "customer.subscription.created" &&
    event.type !== "customer.subscription.deleted" &&
    event.type !== "checkout.session.completed"
  )
    return;
  const obj = event.data.object,
    customer = obj.customer;
  if (typeof customer !== "string") return;
  const s = await resolve("customer", customer);
  if (!s) return;
  const id = s.id;
  const subscription =
    obj.object === "subscription"
      ? obj.id
      : obj.object === "invoice"
        ? obj.parent?.subscription_details?.subscription
        : obj.subscription;
  const current =
    typeof subscription === "string"
      ? await api.subscriptions.retrieve(subscription)
      : undefined;
  const item = current?.items.data[0],
    plan = plans().find(
      (p) =>
        p.configured &&
        !p.pack &&
        p.price === item?.price.id &&
        (!elitePlan(p.key) ||
          (current?.items.data.length === 1 &&
            !current.items.has_more &&
            item?.quantity === 1 &&
            matchesPrice(p.key, item.price))),
    );
  await s.run(async (tx) => {
    if (
      !(
        await tx.execute(
          sql`insert into stripe_events(event,workspace_id) values(${event.id},${id}) on conflict do nothing`,
        )
      ).rowCount
    )
      return;
    if (
      current &&
      item &&
      current.customer === customer &&
      current.metadata.workspace_id === id
    ) {
      await tx.execute(
        sql`update accounts_billing set subscription=${current.id},plan=${plan?.key || null},status=${plan ? current.status : "inactive"},valid_until=to_timestamp(${item.current_period_end}),updated=${event.created},checkout_until=null where workspace_id=${id} and customer=${customer} and updated<=${event.created} and (subscription is null or subscription=${current.id} or status in ('canceled','incomplete_expired'))`,
      );
    }
    if (
      obj.object !== "invoice" ||
      event.type !== "invoice.paid" ||
      obj.status !== "paid" ||
      !Number.isSafeInteger(obj.amount_paid) ||
      obj.amount_paid <= 0 ||
      !obj.id
    )
      return;
    const line = obj.lines.data[0],
      price = line?.pricing?.price_details?.price;
    const grant = plans().find((p) => p.configured && p.price === price);
    if (
      !grant ||
      obj.lines.has_more ||
      obj.lines.data.length !== 1 ||
      line.quantity !== 1
    )
      return;
    if (
      grant.pack
        ? obj.metadata?.workspace_id !== id ||
          obj.metadata.plan !== grant.key ||
          subscription
        : !current ||
          current.customer !== customer ||
          current.id !== subscription ||
          plan?.key !== grant.key ||
          current.metadata.workspace_id !== id ||
          !["subscription_cycle", "subscription_create"].includes(
            obj.billing_reason || "",
          )
    )
      return;
    // Compare the payer to the partner inside the insert trigger without storing billing PII.
    await tx.execute(
      sql`select set_config('app.invoice_email',${obj.customer_email || ""},true)`,
    );
    const [sale] = (
      await tx.execute<{ id: string }>(
        sql`insert into sales(workspace_id,object_id,kind,amount,currency,affiliate) values(${id},${obj.id},${grant.key},${obj.amount_paid},${obj.currency},${current?.metadata.affiliate_code || obj.metadata?.affiliate_code || null}) on conflict do nothing returning id`,
      )
    ).rows;
    if (sale)
      await tx.execute(
        sql`insert into credit_events(workspace_id,job,kind,amount) values(${id},${sale.id},${"Invoice " + obj.id},${grant.credits})`,
      );
  });
}
