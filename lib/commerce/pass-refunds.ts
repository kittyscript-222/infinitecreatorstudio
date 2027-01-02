import type Stripe from "stripe";
import { sql } from "drizzle-orm";
import { resolve } from "./store";
import {
  confirmPass,
  invitation,
  lockBilling,
  starting,
} from "./intro-binding";
import { liveStripe, passMatches, passPlan } from "./studio-intro";

function reference(value: string | { id: string } | null) {
  return typeof value === "string" ? value : value?.id;
}

// A charge can be marked fully refunded while an individual refund is
// pending. Only a full, successful return of funds ends the pass.
export async function reconcilePassRefund(api: Stripe, charge: Stripe.Charge) {
  const intent = reference(charge.payment_intent);
  const customer = reference(charge.customer);
  if (
    !customer ||
    !intent?.startsWith("pi_") ||
    !charge.id ||
    charge.livemode !== liveStripe() ||
    !charge.paid ||
    !charge.refunded ||
    charge.currency !== "usd" ||
    charge.amount <= 0 ||
    charge.amount_refunded !== charge.amount
  )
    return;
  const s = await resolve("customer", customer);
  if (!s) return;
  const id = s.id;
  const marker = "pass-refund:" + intent;
  const binding = await s.run(async (tx) => {
    const info = await invitation(tx, id);
    if (
      !info.intro_session ||
      info.intro_session === starting ||
      info.intro_subscription ||
      (info.intro_payment && info.intro_payment !== intent)
    )
      return;
    if (
      (
        await tx.execute(
          sql`select 1 from stripe_events where workspace_id=${id} and event=${marker}`,
        )
      ).rowCount
    )
      return;
    return info;
  });
  if (!binding?.intro_session) return;
  // If Stripe delivered the refund first, verify the pending reservation
  // directly before allowing a refund to consume it.
  // Guest invoices have a dedicated customer and no Checkout session.
  // Serialize full refunds with the transfer to the verified workspace.
  const heldInvoice =
    !binding.intro_payment && binding.intro_session.startsWith("in_");
  if (!binding.intro_payment && !heldInvoice) {
    const session = await api.checkout.sessions.retrieve(binding.intro_session);
    if (
      session.id !== binding.intro_session ||
      reference(session.payment_intent) !== intent ||
      !passMatches(session, id, customer) ||
      session.amount_total !== charge.amount ||
      session.status !== "complete"
    )
      return;
  }
  let returned = 0;
  for await (const r of api.refunds.list({ charge: charge.id, limit: 100 })) {
    if (
      r.status === "succeeded" &&
      r.currency === charge.currency &&
      reference(r.charge) === charge.id &&
      reference(r.payment_intent) === intent
    )
      returned += r.amount;
  }
  if (returned !== charge.amount) return;
  await s.run(async (tx) => {
    // Serialize against generation holds before calculating the unused grant.
    await tx.execute(
      sql`select 1 from brand_profiles where workspace_id=${id} for update`,
    );
    const state = await lockBilling(tx, id, customer);
    if (heldInvoice) {
      if (!state || state.intro_session !== binding.intro_session)
        throw Error("Retry after pass transfer");
      await tx.execute(
        sql`insert into stripe_events(event,workspace_id) values (${marker},${id}) on conflict do nothing`,
      );
      return;
    }
    if (
      !state ||
      state.intro_subscription ||
      state.intro_session !== binding.intro_session ||
      (state.intro_payment && state.intro_payment !== intent)
    )
      return;
    const [sale] = (
      await tx.execute<{
        id: string;
        amount: number;
      }>(sql`select id,amount from sales
      where workspace_id=${id} and object_id=${intent} and kind=${passPlan}`)
    ).rows;
    if (state.intro_payment && sale?.amount !== charge.amount) return;
    if (
      !(
        await tx.execute(sql`insert into stripe_events(event,workspace_id)
      values (${marker},${id}) on conflict do nothing`)
      ).rowCount
    )
      return;
    if (!state.intro_payment) await confirmPass(tx, id, intent);
    // Preserve any later subscription, including its plan and expiry.
    await tx.execute(sql`update accounts_billing set plan=${passPlan}, status='refunded',
      valid_until=least(valid_until,now()), checkout_until=null
      where workspace_id=${id} and customer=${customer} and subscription is null
      and (plan=${passPlan} or plan is null)`);
    if (!sale) return;
    // Apply usage to the pass first. Never reverse another purchase or
    // create a negative balance for credits already spent.
    await tx.execute(sql`with original as (
      select amount,created_at from credit_events where workspace_id=${id} and job=${sale.id}
        and kind='Studio one-month pass'
    ), unused as (
      select greatest(0,least(
        (select coalesce(sum(amount),0) from credit_events where workspace_id=${id}),
        original.amount,
        original.amount+coalesce((select sum(e.amount) from credit_events e
          where e.workspace_id=${id} and e.created_at>=original.created_at and
          (e.kind='spend' or (e.kind='refund' and exists(select 1 from credit_events c
            where c.workspace_id=e.workspace_id and c.job=e.job and c.kind='spend'
              and c.created_at>=original.created_at)))),0)
      ))::int as amount from original
    ) insert into credit_events(workspace_id,job,kind,amount)
      select ${id},${sale.id},'Studio pass refunded',-amount from unused where amount>0
      on conflict do nothing`);
  });
}

export async function passRefundEvent(
  api: Stripe,
  event: Stripe.ChargeRefundedEvent | Stripe.RefundUpdatedEvent,
) {
  if (event.type === "charge.refunded")
    return reconcilePassRefund(api, event.data.object);
  const refund = event.data.object;
  const id = reference(refund.charge);
  if (!id || refund.status !== "succeeded") return;
  const charge = await api.charges.retrieve(id);
  if (
    charge.id === id &&
    reference(refund.payment_intent) === reference(charge.payment_intent)
  )
    return reconcilePassRefund(api, charge);
}
