import { tierFor, monthlyPlans, monthlyLabel } from "../pricing";
import { elitePlans, elitePlan } from "../agency";
import type Stripe from "stripe";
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
  if (!tierFor(key)) return false;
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

export function checkoutPayload(
  plan: { price: string; pack: boolean },
  customer: string,
  metadata: { workspace_id: string; plan: string; affiliate_code: string },
  back: string,
  returning: boolean,
): Stripe.Checkout.SessionCreateParams {
  return {
    customer,
    metadata,
    client_reference_id: metadata.workspace_id,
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
            ...(!returning ? { trial_period_days: 7 } : {}),
          },
        }),
  };
}
// Check both the billed customer and the Studio workspace before applying a subscription.
export function belongsToWorkspace(
  subscription: { customer: unknown; metadata: Record<string, string> },
  customer: string,
  id: string,
) {
  return (
    !!customer &&
    !!id &&
    subscription.customer === customer &&
    subscription.metadata.workspace_id === id
  );
}

export const monthlyCatalog = Object.entries(monthlyPlans).map(
  ([key, plan]) => ({
    key,
    variable: "STRIPE_PRICE_" + key,
    lookup: "ics_" + key.toLowerCase() + "_v1",
    name: "Infinite Creator Studio · " + plan.name,
    cents: plan.dollars * 100,
  }),
);

// Read all bindings first. Never transfer a lookup key, mutate a price or
// replace a configured ID if the owner has already provisioned a plan.
export async function preparePrices(
  api: Stripe,
  live: boolean,
  apply: boolean,
  env: Record<string, string | undefined>,
) {
  const bindings = await Promise.all(
    monthlyCatalog.map(async (item) => {
      const id = env[item.variable];
      const price = id
        ? await api.prices.retrieve(id)
        : (await api.prices.list({ lookup_keys: [item.lookup], limit: 1 }))
            .data[0];
      if (price && (price.livemode !== live || !matchesTerms(item.key, price)))
        throw Error("Conflicting price");
      return { item, price };
    }),
  );
  const result: Record<string, string> = {};
  for (const { item, price } of bindings) {
    const found =
      price ??
      (apply
        ? await api.prices.create(
            {
              lookup_key: item.lookup,
              product_data: { name: item.name },
              unit_amount: item.cents,
              currency: "usd",
              recurring: { interval: "month" },
              metadata: { studio_plan: item.key },
            },
            { idempotencyKey: item.lookup + "_" + item.cents },
          )
        : undefined);
    if (found && (found.livemode !== live || !matchesTerms(item.key, found)))
      throw Error("Unexpected Stripe response");
    result[item.variable] = found?.id ?? "missing";
  }
  return result;
}
