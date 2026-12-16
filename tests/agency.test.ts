import { test } from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { productionTask, deliveryCsv, hasElite } from "../lib/agency";
import { matchesPrice, plans } from "../lib/commerce/plans";
test("Agency targets count approvals and prioritize revision work", () => {
  const row = {
    scheduled: 2,
    pending: 1,
    ready: 0,
    changes: 0,
    review: 0,
    drafts: 0,
  };
  assert.equal(productionTask(row, 3).gap, 1);
  assert.equal(productionTask(row, 2).go, "calendar");
  assert.equal(productionTask(row, 3).go, "week");
  assert.equal(productionTask({ ...row, ready: 1 }, 3).go, "schedule");
  assert.equal(productionTask({ ...row, ready: 1, review: 1 }, 3).go, "review");
  assert.equal(
    productionTask({ ...row, review: 1, changes: 2 }, 3).go,
    "revisions",
  );
});
test("Elite requires a current subscription and matching price, interval and currency", () => {
  const sub = {
    subscription: "sub_test",
    status: "active",
    plan: "ELITE_MONTH",
    valid_until: new Date(2000),
  };
  assert.ok(hasElite(sub, 1000));
  assert.ok(!hasElite(sub, 2000));
  assert.ok(!hasElite({ ...sub, status: "canceled" }, 1000));
  assert.ok(!hasElite({ ...sub, plan: "PRO_MONTH" }, 1000));
  assert.ok(!hasElite({ ...sub, subscription: null }, 1000));
  for (const [key, interval, amount, credits] of [
    ["ELITE_MONTH", "month", 59900, 3000],
    ["ELITE_YEAR", "year", 599000, 36000],
  ] as const) {
    const id = "price_" + key;
    process.env["STRIPE_PRICE_" + key] = id;
    const price = {
      id,
      active: true,
      billing_scheme: "per_unit",
      type: "recurring",
      currency: "usd",
      unit_amount: amount,
      recurring: { interval, interval_count: 1, usage_type: "licensed" },
    } as Stripe.Price;
    assert.equal(plans().find((p) => p.key === key)?.credits, credits);
    assert.ok(matchesPrice(key, price));
    assert.ok(!matchesPrice(key, { ...price, currency: "eur" }));
    assert.ok(!matchesPrice(key, { ...price, unit_amount: amount - 1 }));
    assert.ok(
      !matchesPrice(key, {
        ...price,
        recurring: { ...price.recurring!, interval: "week" },
      }),
    );
    delete process.env["STRIPE_PRICE_" + key];
  }
});
test("Calendar quotes titles and neutralizes spreadsheet formulas", () => {
  const csv = deliveryCsv([
    {
      title: ' =HYPERLINK("test")\nline',
      kind: "reel",
      scheduledFor: new Date(0),
    },
  ]);
  assert.equal(csv.split("\r\n").length, 3);
  assert.ok(csv.includes('"\' =HYPERLINK(""test"") line"'));
});

import { agencyCampaign } from "../lib/agency-campaign";
test("Agency briefs space distinct formats over a week across month boundaries", () => {
  const brief = {
    topic: "Greenhouse planting",
    notes: "First frost\nPlanting day",
    goal: "First time gardeners",
    start: "2028-02-28",
    count: 3,
    channel: "Instagram",
  };
  const cards = agencyCampaign(brief)!.plan.cards;
  assert.deepEqual(
    cards.map((c) => c.date),
    ["2028-02-28", "2028-03-01", "2028-03-03"],
  );
  assert.equal(cards[1].kind, "carousel");
  assert.match(cards[1].brief, /Planting day/);
  assert.ok(cards.every((c) => !c.result && c.brief.includes(brief.goal)));
  for (const invalid of [
    { count: 8 },
    { start: "2027-02-29" },
    { topic: " " },
    { notes: "" },
    { channel: "unknown" },
  ])
    assert.equal(agencyCampaign({ ...brief, ...invalid }), undefined);
});
