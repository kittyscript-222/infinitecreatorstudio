import type Stripe from "stripe";

// Tie the whole invoice to one captured charge. Split payments, manual invoices
// and missing provider details need separate review, never an estimated payout.
export async function checkPayment(
  api: Stripe,
  sale: { object_id: string; amount: number; currency: string },
) {
  const invoice = await api.invoices.retrieve(sale.object_id, {
    expand: ["payments"],
  });
  const payments = invoice.payments?.data.filter((p) => p.status === "paid");
  if (
    invoice.id !== sale.object_id ||
    invoice.status !== "paid" ||
    invoice.amount_paid !== sale.amount ||
    invoice.currency !== sale.currency ||
    invoice.payments?.has_more ||
    payments?.length !== 1 ||
    payments[0].amount_paid !== sale.amount
  )
    return;
  const payment = payments[0].payment;
  let charge = payment.charge;
  if (payment.type === "payment_intent") {
    const intent = payment.payment_intent;
    if (!intent) return;
    const pi = await api.paymentIntents.retrieve(
      typeof intent === "string" ? intent : intent.id,
      { expand: ["latest_charge"] },
    );
    if (pi.status !== "succeeded") return;
    charge = pi.latest_charge ?? undefined;
  }
  if (!charge) return;
  const paid =
    typeof charge === "string" ? await api.charges.retrieve(charge) : charge;
  if (
    !paid.paid ||
    !paid.captured ||
    paid.status !== "succeeded" ||
    paid.amount_captured !== sale.amount ||
    paid.currency !== sale.currency ||
    !Number.isSafeInteger(paid.amount_refunded) ||
    paid.amount_refunded < 0 ||
    paid.amount_refunded > sale.amount ||
    typeof paid.disputed !== "boolean"
  )
    return;
  return { refunded: paid.amount_refunded, disputed: paid.disputed };
}
