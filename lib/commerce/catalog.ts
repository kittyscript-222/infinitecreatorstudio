import type Stripe from "stripe";
import { monthlyPlans } from "../pricing";
import { matchesTerms } from "./plans";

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
