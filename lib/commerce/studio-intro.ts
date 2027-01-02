import type Stripe from "stripe";
import { monthlyPlans } from "../pricing";

export const introOffer = "dan_studio_first_month_v1";
export const introPlan = "STUDIO_MONTH";
const introCents = 100;
const regularCents = monthlyPlans[introPlan].dollars * 100;
const discount = regularCents - introCents;
const couponId = "ics_" + introOffer;
export const liveStripe = () =>
  /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? "");

// Managed Payments can add local tax after the customer supplies an address.
// Accept only the discounted base or the same base plus Stripe's reported tax.
export function introInvoiceMatches(
  invoice: Pick<
    Stripe.Invoice,
    "amount_paid" | "currency" | "total" | "total_excluding_tax"
  >,
) {
  return (
    invoice.currency === "usd" &&
    (invoice.amount_paid === introCents ||
      (invoice.amount_paid > introCents &&
        invoice.amount_paid === invoice.total &&
        invoice.total_excluding_tax === introCents))
  );
}

export function introMatches(
  session: Stripe.Checkout.Session,
  workspace: string,
  customer: string,
) {
  const coupon = session.discounts?.[0]?.coupon;
  const tax = session.total_details?.amount_tax ?? 0;
  return (
    session.mode === "subscription" &&
    session.customer === customer &&
    session.client_reference_id === workspace &&
    session.metadata?.workspace_id === workspace &&
    session.metadata.plan === introPlan &&
    session.metadata.offer === introOffer &&
    (session.amount_total === introCents ||
      (tax > 0 &&
        session.amount_total === introCents + tax &&
        session.total_details?.amount_discount === discount)) &&
    session.amount_subtotal === regularCents &&
    session.currency === "usd" &&
    session.livemode === liveStripe() &&
    session.discounts?.length === 1 &&
    (typeof coupon === "string" ? coupon : coupon?.id) === couponId
  );
}

// Keep the legacy reservation namespace, but never reuse its Checkout key.
export const passOffer = "dan_studio_one_month_v2";
export const passPlan = "STUDIO_PASS";
export const passCents = 100;

export function passMatches(
  session: Stripe.Checkout.Session,
  workspace: string,
  customer: string,
) {
  const tax = session.total_details?.amount_tax ?? 0;
  return (
    session.mode === "payment" &&
    !session.subscription &&
    session.customer === customer &&
    session.client_reference_id === workspace &&
    session.metadata?.workspace_id === workspace &&
    session.metadata.plan === passPlan &&
    session.metadata.offer === passOffer &&
    session.amount_subtotal === passCents &&
    (session.amount_total === passCents ||
      (tax > 0 && session.amount_total === passCents + tax)) &&
    !session.discounts?.length &&
    !session.total_details?.amount_discount &&
    !session.total_details?.amount_shipping &&
    session.currency === "usd" &&
    session.livemode === liveStripe()
  );
}
