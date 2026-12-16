import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { publicLaunchChecks, catalogReady } from "../lib/launch";
import { jobs } from "../lib/db/worker";

test("full commercial launch needs live payment settings, open access and completed workers", () => {
  const now = Date.now();
  const env = {
    STUDIO_ACCESS: "open",
    BILLING_REQUIRED: "true",
    STRIPE_SECRET_KEY: "rk_live_" + randomUUID(),
    STRIPE_ENABLED: "true",
    STRIPE_WEBHOOK_SECRET: randomUUID(),
    STRIPE_CONNECT_WEBHOOK_SECRET: randomUUID(),
  };
  const rows = jobs.map((job) => ({
    task: job.name,
    status: "Last run succeeded",
    completed: new Date(now - 3000),
    failures: 0,
  }));
  const good = publicLaunchChecks(rows, env, now);
  assert.ok(good.every((check) => check.ok));
  assert.ok(!JSON.stringify(good).includes(env.STRIPE_SECRET_KEY));
  for (const bad of [
    { BILLING_REQUIRED: "false" },
    { STRIPE_SECRET_KEY: "rk_test_fixture" },
    { STUDIO_ACCESS: "invite", STUDIO_INVITE_EMAILS: "member@example.test" },
    { STRIPE_CONNECT_WEBHOOK_SECRET: env.STRIPE_WEBHOOK_SECRET },
  ])
    assert.ok(
      publicLaunchChecks(rows, { ...env, ...bad }, now).some((c) => !c.ok),
    );
  for (const bad of [
    { completed: null },
    { completed: new Date(now - 86400000) },
    { status: "Overdue" },
    { failures: 1 },
    { status: "Retry pending" },
  ])
    assert.ok(
      publicLaunchChecks(
        rows.map((row) => (row.task === "mail" ? { ...row, ...bad } : row)),
        env,
        now,
      ).some((c) => !c.ok),
    );
  assert.ok(publicLaunchChecks([], env, now).some((c) => !c.ok));
});

test("live catalog preflight rejects missing, test, mispriced or unreachable products", async (t) => {
  const old = process.env;
  process.env = { ...old };
  t.after(() => {
    process.env = old;
  });
  for (const name in process.env)
    if (name.startsWith("STRIPE_PRICE_")) delete process.env[name];
  const fixture = (override: Record<string, unknown> = {}) =>
    ({
      prices: {
        retrieve: async (id: string) => ({
          id,
          livemode: true,
          active: true,
          product: { active: true },
          billing_scheme: "per_unit",
          unit_amount:
            id === "price_pro" ? 29900 : id === "price_elite" ? 59900 : 9900,
          currency: "usd",
          type: "recurring",
          recurring: {
            interval: "month",
            interval_count: 1,
            usage_type: "licensed",
          },
          ...override,
        }),
      },
    }) as unknown as Stripe;
  assert.equal(await catalogReady(fixture()), false);
  process.env.STRIPE_PRICE_STUDIO_MONTH = "price_month";
  assert.equal(await catalogReady(fixture()), false);
  process.env.STRIPE_PRICE_PRO_MONTH = "price_pro";
  assert.equal(await catalogReady(fixture()), false);
  process.env.STRIPE_PRICE_ELITE_MONTH = "price_elite";
  assert.equal(await catalogReady(fixture()), true);
  assert.equal(await catalogReady(fixture({ livemode: false })), false);
  assert.equal(
    await catalogReady(fixture({ product: { active: false } })),
    false,
  );
  assert.equal(await catalogReady(fixture({ unit_amount: 3500 })), false);
  assert.equal(
    await catalogReady({
      prices: {
        retrieve: async () => {
          throw Error("offline");
        },
      },
    } as unknown as Stripe),
    false,
  );
});
