import type Stripe from "stripe";
import { sql } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { db, digest, identify, provisionIn, scopedDb } from "../db/scoped";
import { reserve } from "../db/limits";
import {
  bindInvitation,
  invitation,
  starting,
  releaseGuestInvoice,
} from "./intro-binding";
import { liveStripe, passCents } from "./studio-intro";
import { stripe } from "./payments";
import { grantPass } from "./plans";

export const invoiceOffer = "studio_private_invoice_v1";
const redeemed = "invitation:" + invoiceOffer + ":claimed";
// Internal ledger identity only. This cannot be an email, a login or a Stripe contact.
const ledgerIdentity = "ledger:" + invoiceOffer;

export function acceptsLink(token: unknown) {
  const expected = process.env.DAN_PAYMENT_LINK_HASH;
  return (
    typeof token === "string" &&
    /^[a-f0-9]{64}$/.test(token) &&
    !!expected &&
    /^[a-f0-9]{64}$/.test(expected) &&
    timingSafeEqual(Buffer.from(digest(token)), Buffer.from(expected))
  );
}

async function ledger(create: boolean) {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${ledgerIdentity},0))`,
    );
    const [owner] = (
      await tx.execute<{ id: string; disabled: boolean }>(
        sql`select id,disabled from users where email=${ledgerIdentity} and email_verified is null`,
      )
    ).rows;
    if (!owner) {
      if (!create) return;
      const { person, id } = await provisionIn(tx, ledgerIdentity, null, null);
      return { user: person.id, id };
    }
    if (owner.disabled) throw Error("Pass unavailable");
    await identify(tx, owner.id);
    const [work] = (
      await tx.execute<{ id: string }>(
        sql`select id from workspaces where created_by=${owner.id}`,
      )
    ).rows;
    return { user: owner.id, id: work.id };
  });
}

function valid(i: Stripe.Invoice, id: string, customer: string) {
  return (
    i.customer === customer &&
    i.metadata?.offer === invoiceOffer &&
    i.metadata?.ledger === id &&
    i.livemode === liveStripe() &&
    i.auto_advance === false &&
    i.currency === "usd" &&
    i.total === passCents &&
    i.amount_due === passCents &&
    i.subtotal === passCents &&
    !i.lines.has_more &&
    i.lines.data.length === 1 &&
    i.lines.data[0].amount === passCents &&
    !i.discounts?.length &&
    !i.customer_email
  );
}

async function prepare(api: Stripe, user: string, id: string, create: boolean) {
  const { run } = scopedDb(user, id);
  const initial = await run(async (tx) => {
    await tx.execute(
      sql`insert into accounts_billing(workspace_id) values(${id}) on conflict do nothing`,
    );
    const [record] = (
      await tx.execute<{ customer: string | null }>(
        sql`select customer from accounts_billing where workspace_id=${id} for update`,
      )
    ).rows;
    if (
      (
        await tx.execute(
          sql`select from stripe_events where workspace_id=${id} and event=${redeemed}`,
        )
      ).rowCount
    )
      return;
    return {
      customer: record.customer,
      session: (await invitation(tx, id)).intro_session,
    };
  });
  if (!initial) return;
  if (
    !create &&
    (!initial.session || initial.session === starting || !initial.customer)
  )
    return null;
  const metadata = { offer: invoiceOffer, ledger: id };
  const key = (step: string) => ({
    idempotencyKey: invoiceOffer + "-" + id + "-" + step,
  });
  let customer = initial.customer;
  if (!customer) {
    const created = await api.customers.create(
      { name: "Dan", metadata },
      key("customer"),
    );
    if (
      created.email ||
      created.livemode !== liveStripe() ||
      created.metadata.ledger !== id
    )
      throw Error("Customer mismatch");
    customer = created.id;
    if (
      !(await run(
        async (tx) =>
          (
            await tx.execute(sql`update accounts_billing set customer=${created.id} where workspace_id=${id}
    and (customer is null or customer=${created.id}) and not exists(select from stripe_events where workspace_id=${id} and event=${redeemed})`)
          ).rowCount,
      ))
    )
      return;
  }
  const customerId = customer;
  let invoiceId = initial.session;
  if (!invoiceId || invoiceId === starting) {
    if (
      !(await run((tx) => bindInvitation(tx, id, customerId, null, starting)))
    )
      return;
    // No email, no automatic collection and no card on file. Only the guest
    // can authorize payment on Stripe's hosted invoice page.
    const draft = await api.invoices.create(
      {
        customer: customerId,
        collection_method: "charge_automatically",
        auto_advance: false,
        pending_invoice_items_behavior: "exclude",
        payment_settings: { payment_method_types: ["card"] },
        metadata,
        description: "One month of Infinite Creator Studio. No renewal.",
      },
      key("draft"),
    );
    if (
      draft.status !== "draft" ||
      draft.customer !== customerId ||
      draft.metadata?.ledger !== id ||
      draft.auto_advance !== false
    )
      throw Error("Unexpected draft");
    // Persist the draft ID before adding an item or exposing a payable URL.
    if (
      !(await run((tx) =>
        bindInvitation(tx, id, customerId, starting, draft.id),
      ))
    )
      return;
    invoiceId = draft.id;
  }
  const invoice = await api.invoices.retrieve(invoiceId, {
    expand: ["payments"],
  });
  if (
    invoice.id !== invoiceId ||
    invoice.customer !== customerId ||
    invoice.metadata?.ledger !== id ||
    invoice.metadata.offer !== invoiceOffer ||
    invoice.auto_advance !== false ||
    invoice.livemode !== liveStripe()
  )
    throw Error("Invoice mismatch");
  if (invoice.status !== "draft") return invoice;
  if (!create) return null;
  let itemized = invoice;
  if (!invoice.lines.data.length) {
    await api.invoiceItems.create(
      {
        invoice: invoice.id,
        customer: customerId,
        amount: passCents,
        currency: "usd",
        description: "Studio · one month",
      },
      key("line-" + invoice.id),
    );
    itemized = await api.invoices.retrieve(invoice.id);
  }
  if (!valid(itemized, id, customerId)) throw Error("Unexpected amount");
  return api.invoices.finalizeInvoice(
    invoice.id,
    { auto_advance: false },
    key("final-" + invoice.id),
  );
}

export type PayResult =
  | { url: string }
  | {
      error:
        | "offline"
        | "link"
        | "limit"
        | "claimed"
        | "paid"
        | "owner"
        | "plan"
        | "refunded"
        | "pending";
    }
  | { active: true };
export async function invoicePayment(
  token: unknown,
  claim?: { user: string; workspace: string },
  api = stripe(),
  create = !claim,
): Promise<PayResult> {
  if (!acceptsLink(token)) return { error: "link" };
  if (
    !api ||
    !process.env.STRIPE_WEBHOOK_SECRET ||
    (process.env.APP_URL === "https://www.infinitecreatorstudio.io" &&
      !liveStripe())
  )
    return { error: "offline" };
  if (!(await reserve("privateCheckoutTotal", invoiceOffer)))
    return { error: "limit" };
  const holding = await ledger(create);
  if (!holding) return { error: "pending" };
  const invoice = await prepare(api, holding.user, holding.id, create);
  if (invoice === null) return { error: "pending" };
  if (!invoice) return { error: "claimed" };
  const customer = invoice.customer;
  if (typeof customer !== "string" || !valid(invoice, holding.id, customer))
    return { error: "offline" };
  if (
    invoice.status === "open" &&
    invoice.amount_remaining === passCents &&
    !invoice.amount_paid &&
    invoice.hosted_invoice_url?.startsWith("https://invoice.stripe.com/")
  ) {
    return !create || claim
      ? { error: "pending" }
      : { url: invoice.hosted_invoice_url };
  }
  if (
    invoice.status !== "paid" ||
    invoice.amount_paid !== passCents ||
    invoice.amount_remaining !== 0
  )
    return { error: "pending" };
  const paid = invoice.status_transitions.paid_at;
  const payment = invoice.payments?.data[0];
  const reference = payment?.payment.payment_intent;
  const intentId = typeof reference === "string" ? reference : reference?.id;
  if (
    !paid ||
    paid < invoice.created ||
    paid > Date.now() / 1000 + 60 ||
    !payment ||
    payment.status !== "paid" ||
    payment.amount_paid !== passCents ||
    invoice.payments?.has_more ||
    invoice.payments?.data.length !== 1 ||
    !intentId?.startsWith("pi_")
  )
    return { error: "pending" };
  const intent = await api.paymentIntents.retrieve(intentId, {
    expand: ["latest_charge"],
  });
  const charge = intent.latest_charge;
  if (
    intent.id !== intentId ||
    intent.customer !== customer ||
    intent.currency !== "usd" ||
    intent.livemode !== liveStripe() ||
    intent.status !== "succeeded" ||
    intent.amount_received !== passCents ||
    !charge ||
    typeof charge === "string" ||
    charge.customer !== customer ||
    charge.payment_intent !== intentId ||
    charge.livemode !== liveStripe() ||
    charge.currency !== "usd" ||
    charge.amount !== passCents ||
    !charge.paid ||
    !charge.captured
  )
    return { error: "pending" };
  if (charge.refunded || charge.amount_refunded || charge.disputed)
    return { error: "refunded" };
  if (!claim) return { error: "paid" };

  // A verified workspace owner must explicitly accept the paid pass. Transfer
  // the one reservation and grant credits in a single transaction.
  const { user, workspace } = claim;
  return scopedDb(user, workspace).run<PayResult>(async (tx, role) => {
    if (
      role !== "owner" ||
      !(
        await tx.execute(
          sql`select from users where id=${user} and email_verified is not null and not disabled`,
        )
      ).rowCount
    )
      return { error: "owner" };
    await tx.execute(
      sql`insert into accounts_billing(workspace_id) values(${workspace}) on conflict do nothing`,
    );
    if (
      !(
        await tx.execute(
          sql`select from accounts_billing where workspace_id=${workspace} and customer is null and subscription is null and plan is null and (checkout_until is null or checkout_until<=now()) for update`,
        )
      ).rowCount
    )
      return { error: "plan" };
    await identify(tx, holding.user, holding.id);
    await tx.execute(
      sql`select from accounts_billing where workspace_id=${holding.id} for update`,
    );
    if (
      (
        await tx.execute(
          sql`select from stripe_events where workspace_id=${holding.id} and event=${"pass-refund:" + intentId}`,
        )
      ).rowCount
    )
      return { error: "refunded" };
    if (!(await releaseGuestInvoice(tx, holding.id, customer, invoice.id)))
      return { error: "claimed" };
    await tx.execute(
      sql`insert into stripe_events(event,workspace_id) values (${redeemed},${holding.id})`,
    );
    await tx.execute(
      sql`update accounts_billing set customer=null where workspace_id=${holding.id} and customer=${customer}`,
    );
    await identify(tx, user, workspace);
    await tx.execute(
      sql`update accounts_billing set customer=${customer} where workspace_id=${workspace} and customer is null`,
    );
    if (
      !(await bindInvitation(tx, workspace, customer, null, starting)) ||
      !(await bindInvitation(tx, workspace, customer, starting, invoice.id))
    )
      throw Error("Pass transfer failed");
    await grantPass(tx, workspace, customer, intentId, paid, passCents);
    return { active: true };
  });
}
