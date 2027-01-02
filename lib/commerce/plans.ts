import { passRefundEvent, reconcilePassRefund } from "./pass-refunds";
import { reserve } from "../db/limits";
import {
  invitation,
  lockBilling,
  confirmInvitation,
  confirmPass,
  closeUnpaid,
  starting,
} from "./intro-binding";
import {
  passOffer,
  passPlan,
  passMatches,
  introOffer,
  introPlan,
  introMatches,
  introInvoiceMatches,
} from "./studio-intro";
import { monthlyPlans } from "../pricing";
import { elitePlan } from "../agency";
import {
  plans,
  matchesPrice,
  matchesTerms,
  checkoutPayload,
  belongsToWorkspace,
} from "./catalog";
export { plans, matchesPrice, matchesTerms } from "./catalog";
import type Stripe from "stripe";
import { sql } from "drizzle-orm";
import { stripe } from "./payments";
import { resolve } from "./store";
import { scopedDb, type Tx } from "../db/scoped";
// Checkout and the operator's catalog preflight must agree on product state,
// mode and allowances. An expanded product avoids a second Stripe request.
export function matchesProduct(
  key: string,
  price: Stripe.Price,
  live: boolean,
) {
  const plan = plans().find((p) => p.key === key && p.configured);
  return !!plan && price.id === plan.price && !productIssue(plan, price, live);
}
export function productIssue(
  plan: { key: string; credits: number },
  price: Stripe.Price,
  live: boolean,
) {
  const product = price.product;
  if (
    !matchesTerms(plan.key, price) ||
    price.livemode !== live ||
    !product ||
    typeof product === "string" ||
    product.deleted ||
    !product.active ||
    product.livemode !== live
  )
    return "Unavailable catalog entry";
  for (const m of [price.metadata, product.metadata]) {
    if (
      (m?.studio_plan && m.studio_plan !== plan.key) ||
      (plan.key.endsWith("_MONTH") &&
        m?.monthly_credits &&
        m.monthly_credits !== String(plan.credits))
    )
      return "Conflicting plan or credit allowance";
  }
}
export type Billing = {
  customer: string | null;
  subscription: string | null;
  plan: string | null;
  status: string;
  valid_until: Date | string | null;
  checkout_until: Date | string | null;
  intro_session?: string | null;
  intro_subscription?: string | null;
  intro_payment?: string | null;
};
export function activePass(info?: Billing | null, now = Date.now()) {
  return !!(
    info?.plan === passPlan &&
    info.status === "paid" &&
    !info.subscription &&
    info.valid_until &&
    new Date(info.valid_until).getTime() > now
  );
}

export function reservedInvitation(
  info?: Pick<
    Billing,
    "intro_session" | "intro_subscription" | "intro_payment"
  > | null,
) {
  return !!(
    info?.intro_session &&
    !info.intro_subscription &&
    !info.intro_payment
  );
}

export async function billing(user: string, id: string) {
  return scopedDb(user, id).run(async (tx, role) => {
    const row = (
      await tx.execute<Billing>(
        sql`select customer,subscription,plan,status,valid_until,checkout_until from accounts_billing where workspace_id=${id}`,
      )
    ).rows[0];
    if (!row || role === "member") return row;
    return { ...row, ...(await invitation(tx, id)) };
  });
}
// Check the provider as well as the local subscription. A completed Checkout
// can outlive the local lock while its webhook is still being retried.
export async function canSubscribe(api: Stripe, customer: string) {
  const page = await api.subscriptions.list({
    customer,
    status: "all",
    limit: 100,
  });
  return (
    !page.has_more &&
    page.data.every(
      (row) =>
        row.customer === customer &&
        ["canceled", "incomplete_expired"].includes(row.status),
    )
  );
}

export function pendingCheckout(info: Billing | undefined, now = Date.now()) {
  return !!(
    info?.customer &&
    info.checkout_until &&
    new Date(info.checkout_until).getTime() > now &&
    (!info.subscription ||
      ["canceled", "incomplete_expired"].includes(info.status))
  );
}

export async function billingCustomer(
  user: string,
  id: string,
  api: Stripe,
  customer: string | null,
  guestEmail?: string,
) {
  const { run } = scopedDb(user, id);
  if (!customer) {
    const c = await api.customers.create(
      {
        ...(guestEmail ? { email: guestEmail } : {}),
        metadata: {
          workspace_id: id,
          ...(guestEmail ? { guest_pass: passOffer } : {}),
        },
      },
      { idempotencyKey: "customer-" + id },
    );
    customer = c.id;
    const bound = await run(async (tx, role) => {
      if (role !== "owner") return false;
      const result = await tx.execute(
        sql`update accounts_billing set customer=${c.id} where workspace_id=${id} and (customer is null or customer=${c.id})`,
      );
      return result.rowCount === 1;
    });
    if (!bound) return;
  }
  return customer;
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
    const row = (
      await tx.execute<Billing>(
        sql`select * from accounts_billing where workspace_id=${id}`,
      )
    ).rows[0];
    return { ...row, ...(await invitation(tx, id)) };
  });
  // A Stripe URL grants access on its own. Verify the binding again after
  // the network call, without holding a DB connection across that call.
  const authorizedLink = (
    customer: string,
    url: string | null,
    lock?: Date | string,
  ) =>
    run(async (tx, role) => {
      if (role !== "owner" || !url) return;
      const [latest] = (
        await tx.execute<Billing>(
          sql`select * from accounts_billing where workspace_id=${id}`,
        )
      ).rows;
      if (latest?.customer !== customer) return;
      if (
        lock &&
        (!pendingCheckout(latest) ||
          !latest.checkout_until ||
          new Date(latest.checkout_until).getTime() !==
            new Date(lock).getTime())
      )
        return;
      return url;
    });
  if (
    (reservedInvitation(info) || activePass(info)) &&
    key !== "manage" &&
    !key.startsWith("CREDITS_")
  )
    return;
  const back = process.env.APP_URL + "/billing";
  if (key === "manage" && info.customer && info.plan !== passPlan) {
    const portal = await api.billingPortal.sessions.create({
      customer: info.customer,
      return_url: back,
    });
    return authorizedLink(info.customer, portal.url);
  }
  const plan = plans().find((p) => p.key === key && p.configured);
  // Verify the actual provider price before creating a customer or taking a checkout lock.
  if (!plan?.price || !matchesPrice(key, await api.prices.retrieve(plan.price)))
    return;
  const metadata = { workspace_id: id, plan: key, affiliate_code: partner };
  const customer = await billingCustomer(user, id, api, info.customer);
  if (!customer) return;
  let checkoutLock: Date | string | undefined;
  if (!plan.pack) {
    if (
      pendingCheckout(info) ||
      (info.subscription &&
        !["canceled", "incomplete_expired"].includes(info.status))
    )
      return;

    const locked = await run(async (tx, role) => {
      if (role !== "owner") throw Error("Owner required");
      const state = await lockBilling(tx, id, customer);
      if (!state || reservedInvitation(state)) return;
      return tx.execute<{
        checkout_until: Date | string;
      }>(sql`update accounts_billing set checkout_until=now()+interval '32 minutes'
        where workspace_id=${id} and customer=${customer}
        and subscription is not distinct from ${info.subscription}
        and (plan is distinct from ${passPlan} or valid_until <= now())
        and (subscription is null or status in ('canceled','incomplete_expired'))
        and (checkout_until is null or checkout_until<=now()) returning checkout_until`);
    });
    checkoutLock = locked?.rows[0]?.checkout_until;
    if (!checkoutLock) return;
  }
  const session = await api.checkout.sessions.create(
    checkoutPayload(
      { price: plan.price, pack: plan.pack },
      customer,
      metadata,
      back,
      !!info.subscription,
    ),
  );
  return authorizedLink(customer, session.url, checkoutLock);
}
// Stripe destinations can be pinned to pre-Basil invoice shapes. Normalize
// both references before applying the same entitlement and credit rules.
// A conflicting or malformed reference must never become a one-off purchase.
function billingReference(...values: unknown[]) {
  let found: string | undefined;
  for (const value of values) {
    if (value == null) continue;
    const id = typeof value === "object" && "id" in value ? value.id : value;
    if (typeof id !== "string" || !id.trim() || (found && found !== id))
      throw Error("Invalid billing reference");
    found = id;
  }
  return found;
}
async function recordPass(
  s: NonNullable<Awaited<ReturnType<typeof resolve>>>,
  customer: string,
  session: Stripe.Checkout.Session,
  created: number,
  key: string,
) {
  const id = s.id;
  const intent = billingReference(session.payment_intent);
  if (
    !intent ||
    !intent.startsWith("pi_") ||
    !passMatches(session, id, customer) ||
    session.status !== "complete" ||
    session.payment_status !== "paid" ||
    !session.amount_total
  )
    return;
  const amount = session.amount_total;
  return s.run(async (tx) => {
    const state = await lockBilling(tx, id, customer);
    if (
      !state ||
      !reservedInvitation(state) ||
      state.intro_session !== session.id
    )
      return;
    const recorded = await tx.execute(
      sql`insert into stripe_events(event,workspace_id) values(${key},${id}) on conflict do nothing`,
    );
    if (!recorded.rowCount) return;
    await grantPass(tx, id, customer, intent, created, amount);
  });
}
export async function grantPass(
  tx: Tx,
  id: string,
  customer: string,
  intent: string,
  created: number,
  amount: number,
) {
  const applied = await tx.execute(sql`update accounts_billing
        set subscription=null,plan=${passPlan},status='paid',checkout_until=null,
        valid_until=((to_timestamp(${created}) at time zone 'UTC') + interval '1 month') at time zone 'UTC',
        updated=greatest(updated,${created})
        where workspace_id=${id} and customer=${customer}
        and (subscription is null or status in ('canceled','incomplete_expired'))`);
  if (!applied.rowCount) throw Error("Private pass billing conflict");
  await confirmPass(tx, id, intent);
  const [sale] = (
    await tx.execute<{ id: string }>(
      sql`insert into sales(workspace_id,object_id,kind,amount,currency)
        values(${id},${intent},${passPlan},${amount},'usd') returning id`,
    )
  ).rows;
  await tx.execute(sql`insert into credit_events(workspace_id,job,kind,amount)
        values(${id},${sale.id},'Studio one-month pass',${monthlyPlans.STUDIO_MONTH.credits})`);
}

// A signed-in owner can recover a missed webhook, using only the session
// already bound to this workspace and Stripe's original settlement time.
export async function recoverPass(user: string, id: string, api = stripe()) {
  if (!api) return "offline";
  const info = await scopedDb(user, id).run(async (tx, role) => {
    if (role !== "owner") return;
    const [row] = (
      await tx.execute<{ customer: string }>(
        sql`select customer from accounts_billing where workspace_id=${id}`,
      )
    ).rows;
    if (row?.customer)
      return { ...(await invitation(tx, id)), customer: row.customer };
  });
  if (
    !info?.intro_session ||
    info.intro_session === starting ||
    info.intro_subscription ||
    info.intro_payment
  )
    return "refresh";
  if (!(await reserve("privatePaymentCheck", user))) return "limit";
  const session = await api.checkout.sessions.retrieve(info.intro_session, {
    expand: ["invoice", "payment_intent.latest_charge"],
  });
  if (
    session.id !== info.intro_session ||
    !passMatches(session, id, info.customer)
  )
    return "offline";
  const s = await resolve("customer", info.customer);
  if (s?.id !== id) return "offline";
  if (session.status === "expired" && session.payment_status === "unpaid") {
    await s.run((tx) => closeUnpaid(tx, id, info.customer, session.id));
    return "refresh";
  }
  if (session.status === "open") return "refresh";
  if (session.status !== "complete" || session.payment_status !== "paid")
    return "pending";
  const invoice = session.invoice,
    intent = session.payment_intent;
  if (
    !invoice ||
    typeof invoice === "string" ||
    invoice.status !== "paid" ||
    invoice.customer !== info.customer ||
    invoice.amount_paid !== session.amount_total ||
    invoice.currency !== session.currency ||
    invoice.livemode !== session.livemode ||
    !intent ||
    typeof intent === "string" ||
    intent.status !== "succeeded" ||
    intent.customer !== info.customer ||
    intent.livemode !== session.livemode ||
    intent.amount_received !== session.amount_total ||
    intent.currency !== session.currency
  )
    return "pending";
  const paidAt = invoice.status_transitions?.paid_at;
  if (
    !paidAt ||
    !Number.isSafeInteger(paidAt) ||
    paidAt < session.created ||
    paidAt > Date.now() / 1000 + 60
  )
    return "pending";
  const charge = intent.latest_charge;
  if (
    !charge ||
    typeof charge === "string" ||
    !charge.paid ||
    charge.customer !== info.customer ||
    charge.amount !== session.amount_total ||
    charge.currency !== session.currency ||
    charge.livemode !== session.livemode ||
    billingReference(charge.payment_intent) !== intent.id
  )
    return "pending";
  if (charge.refunded) {
    await reconcilePassRefund(api, charge);
    return "pending";
  }
  await recordPass(
    s,
    info.customer,
    session,
    paidAt,
    "pass-settlement:" + session.id,
  );
  return "refresh";
}

export async function billingEvent(event: Stripe.Event, api = stripe()) {
  if (!api) return;
  if (event.type === "charge.refunded" || event.type === "refund.updated")
    return passRefundEvent(api, event);
  if (
    event.type === "checkout.session.expired" ||
    event.type === "checkout.session.async_payment_failed"
  ) {
    const session = event.data.object;
    const customer = billingReference(session.customer);
    if (
      !customer ||
      session.metadata?.offer !== passOffer ||
      session.payment_status !== "unpaid" ||
      session.status !==
        (event.type === "checkout.session.expired" ? "expired" : "complete")
    )
      return;
    const target = await resolve("customer", customer);
    if (target && passMatches(session, target.id, customer))
      await target.run((tx) =>
        closeUnpaid(tx, target.id, customer, session.id),
      );
    return;
  }
  if (
    event.type !== "invoice.paid" &&
    event.type !== "invoice.payment_failed" &&
    event.type !== "customer.subscription.updated" &&
    event.type !== "customer.subscription.created" &&
    event.type !== "customer.subscription.deleted" &&
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.async_payment_succeeded"
  )
    return;
  const obj = event.data.object,
    customer = billingReference(obj.customer);
  if (!customer) return;
  const s = await resolve("customer", customer);
  if (!s) return;
  const id = s.id;
  // A retry of an acknowledged event should also succeed during a Stripe outage.
  // The insert in the fulfillment transaction remains the concurrent-delivery guard.
  if (
    (
      await s.run((tx) =>
        tx.execute(
          sql`select 1 from stripe_events where workspace_id=${id} and event=${event.id}`,
        ),
      )
    ).rowCount
  )
    return;
  // Bearer-link invoices only grant access after a verified owner claims
  // them. Never apply the regular subscription or credit pack paths here.
  if (
    obj.object === "invoice" &&
    obj.metadata?.offer === "studio_private_invoice_v1"
  )
    return;
  // Managed Payments may finish after checkout.session.completed. The
  // platform already receives invoice.paid, so verify the bound session on
  // that path too. The redirect URL cannot grant or extend a pass.
  if (obj.metadata?.offer === passOffer || obj.metadata?.plan === passPlan) {
    if (
      obj.metadata.offer !== passOffer ||
      obj.metadata.plan !== passPlan ||
      obj.metadata.workspace_id !== id ||
      !Number.isSafeInteger(event.created) ||
      event.created <= 0
    )
      return;
    let session: Stripe.Checkout.Session;
    if (obj.object === "checkout.session") {
      session = obj;
    } else if (
      obj.object === "invoice" &&
      event.type === "invoice.paid" &&
      obj.status === "paid"
    ) {
      const binding = await billing(s.user, id);
      if (
        !reservedInvitation(binding) ||
        !binding?.intro_session ||
        binding.intro_session === starting
      )
        return;
      session = await api.checkout.sessions.retrieve(binding.intro_session);
      if (session.status !== "complete" || session.payment_status !== "paid")
        throw Error("Waiting for private checkout confirmation");
      if (
        billingReference(session.invoice) !== obj.id ||
        obj.amount_paid !== session.amount_total ||
        obj.currency !== session.currency
      )
        return;
    } else return;
    return recordPass(s, customer, session, event.created, event.id);
  }
  if (event.type === "checkout.session.async_payment_succeeded") return;
  const subscription =
    obj.object === "subscription"
      ? obj.id
      : obj.object === "invoice"
        ? billingReference(
            obj.parent?.subscription_details?.subscription,
            "subscription" in obj ? obj.subscription : undefined,
          )
        : billingReference(obj.subscription);
  const current =
    typeof subscription === "string"
      ? await api.subscriptions.retrieve(subscription)
      : undefined;
  if (current && current.id !== subscription)
    throw Error("Subscription reference mismatch");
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
  // The first paid invoice can arrive before checkout.session.completed.
  // Bind only the paid session reserved by this owner. Subsequent events go
  // through normal subscription changes, renewals and cancellation below.
  let verifiedSession: string | undefined;
  const introCheckout =
    obj.object === "checkout.session" && obj.metadata?.offer === introOffer;
  if (introCheckout || current?.metadata?.offer === introOffer) {
    if (
      !current ||
      current.metadata?.offer !== introOffer ||
      current.customer !== customer ||
      current.metadata.workspace_id !== id
    )
      return;
    const binding = await billing(s.user, id);
    if (
      !binding?.intro_session ||
      binding.intro_payment ||
      binding.intro_session === starting ||
      (binding.intro_subscription && binding.intro_subscription !== current.id)
    )
      return;
    const firstInvoice =
      obj.object === "invoice" && obj.billing_reason === "subscription_create";
    if (
      firstInvoice &&
      event.type === "invoice.paid" &&
      !introInvoiceMatches(obj)
    )
      return;
    if (!binding.intro_subscription) {
      if (
        plan?.key !== introPlan ||
        (!introCheckout &&
          !(
            firstInvoice &&
            event.type === "invoice.paid" &&
            obj.status === "paid"
          ))
      )
        return;
      const session = introCheckout
        ? obj
        : await api.checkout.sessions.retrieve(binding.intro_session);
      if (!introCheckout && session.status === "open")
        throw Error("Waiting for private checkout confirmation");
      if (
        session.id !== binding.intro_session ||
        !introMatches(session, id, customer) ||
        session.status !== "complete" ||
        session.payment_status !== "paid" ||
        billingReference(session.subscription) !== current.id
      )
        return;
      verifiedSession = session.id;
    }
  }
  await s.run(async (tx) => {
    if (
      !(
        await tx.execute(
          sql`insert into stripe_events(event,workspace_id) values(${event.id},${id}) on conflict do nothing`,
        )
      ).rowCount
    )
      return;
    if (current) {
      const state = await lockBilling(tx, id, customer);
      if (!state) return;
      if (verifiedSession) {
        if (
          state.intro_payment ||
          state.intro_session !== verifiedSession ||
          (state.intro_subscription && state.intro_subscription !== current.id)
        )
          return;
        if (!state.intro_subscription)
          await confirmInvitation(tx, id, current.id);
      } else if (reservedInvitation(state)) return;
    }
    if (current && item && belongsToWorkspace(current, customer, id)) {
      await tx.execute(
        sql`update accounts_billing set subscription=${current.id},plan=${plan?.key || null},status=${plan ? current.status : "inactive"},valid_until=to_timestamp(${item.current_period_end}),updated=${event.created},checkout_until=null where workspace_id=${id} and customer=${customer} and updated<=${event.created}
          and (plan is distinct from ${passPlan} or (valid_until<=now() and ${current.status} not in ('canceled','incomplete_expired')))
          and (subscription is null
          or (status in ('canceled','incomplete_expired') and subscription<>${current.id} and ${current.status} not in ('canceled','incomplete_expired'))
          or (status not in ('canceled','incomplete_expired') and subscription=${current.id}))`,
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
      price = billingReference(
        line?.pricing?.price_details?.price,
        line && "price" in line ? line.price : undefined,
      );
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
