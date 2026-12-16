import assert from "node:assert/strict";
import { test } from "node:test";
import type Stripe from "stripe";
import { matchesPrice, plans } from "../lib/commerce/plans";
import { monthlyPlans } from "../lib/pricing";

test("public monthly prices match the billing catalog and reject the former Pro price", () => {
  assert.deepEqual(
    Object.values(monthlyPlans).map((p) => [p.name, p.dollars]),
    [
      ["Studio", 99],
      ["Pro", 299],
      ["Elite Agency", 599],
    ],
  );
  process.env.STRIPE_PRICE_PRO_MONTH = "price_pro_test";
  const pro = plans().find((p) => p.key === "PRO_MONTH");
  assert.equal(pro?.name, "Pro · $299 monthly");
  const price = {
    id: "price_pro_test",
    active: true,
    billing_scheme: "per_unit",
    currency: "usd",
    unit_amount: 29900,
    type: "recurring",
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
  } as Stripe.Price;
  assert.ok(matchesPrice("PRO_MONTH", price));
  assert.ok(!matchesPrice("PRO_MONTH", { ...price, unit_amount: 24900 }));
  assert.ok(!matchesPrice("PRO_MONTH", { ...price, currency: "eur" }));
});

import { preparePrices } from "../lib/commerce/catalog";
test("catalog creation is opt-in, repeatable and refuses a conflicting binding before writing", async () => {
  const rows = new Map<string, Stripe.Price>();
  let writes = 0;
  const api = {
    prices: {
      list: async ({ lookup_keys: [key] }: { lookup_keys: string[] }) => ({
        data: rows.has(key) ? [rows.get(key)] : [],
      }),
      retrieve: async () => ({ livemode: true }),
      create: async (p: Stripe.PriceCreateParams) => {
        const price = {
          ...p,
          id: "price_" + ++writes,
          active: true,
          livemode: false,
          billing_scheme: "per_unit",
          type: "recurring",
          recurring: {
            ...p.recurring,
            interval_count: 1,
            usage_type: "licensed",
          },
        } as unknown as Stripe.Price;
        rows.set(p.lookup_key!, price);
        return price;
      },
    },
  } as unknown as Stripe;
  await preparePrices(api, false, false, {});
  await assert.rejects(
    preparePrices(api, false, true, {
      STRIPE_PRICE_ELITE_MONTH: "price_wrong",
    }),
  );
  assert.equal(writes, 0);
  const first = await preparePrices(api, false, true, {});
  assert.deepEqual(await preparePrices(api, false, true, {}), first);
  assert.equal(writes, 3);
  await assert.rejects(preparePrices(api, true, true, {}));
});
