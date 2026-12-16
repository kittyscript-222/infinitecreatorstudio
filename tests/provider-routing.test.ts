import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { stripeRouting, resendRouting } from "../lib/provider-routing";
const origin = "https://studio.example.test";
test("Stripe routing isolates the two live callbacks and verifies subscriptions", async () => {
  const hook = {
    livemode: true,
    url: origin + "/api/webhooks/stripe",
    enabled_events: ["*"],
    status: "enabled",
  };
  const api = (data: unknown[]) =>
    ({
      webhookEndpoints: { list: async () => ({ data }) },
    }) as unknown as Stripe;
  assert.deepEqual(
    await stripeRouting(
      api([hook, { ...hook, url: hook.url + "-connect" }]),
      origin,
    ),
    { stripe: true, "stripe-connect": true },
  );
  for (const override of [
    { livemode: false },
    { status: "disabled" },
    { url: hook.url + "/" },
    { enabled_events: ["invoice.paid"] },
  ]) {
    assert.equal(
      (await stripeRouting(api([{ ...hook, ...override }]), origin)).stripe,
      false,
    );
  }
});
test("Resend inspection is read-only and distinguishes inaccessible from incomplete", async () => {
  const env = { RESEND_API_KEY: "fixture", APP_URL: origin };
  const endpoint = origin + "/api/webhooks/resend";
  const hook = {
    endpoint,
    status: "enabled",
    events: ["email.complained", "email.bounced"],
  };
  const run = (data: unknown[]) =>
    resendRouting(env, async () => Response.json({ data }));
  assert.equal(await run([hook]), "matching");
  for (const override of [
    { endpoint: origin + "/other" },
    { status: "disabled" },
    { events: ["email.bounced"] },
  ])
    assert.equal(
      await run([{ ...hook, ...override }]),
      "missing or incomplete",
    );
  assert.equal(
    await resendRouting(env, async () => new Response(null, { status: 403 })),
    "verify in Resend",
  );
});
