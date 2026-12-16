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
  process.env.PRO_PERIOD_CREDITS = "100";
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
