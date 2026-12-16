import type Stripe from "stripe";
import { reportFailure } from "./failures";

const routes = {
  stripe: [
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "invoice.paid",
    "invoice.payment_failed",
    "checkout.session.completed",
  ],
  "stripe-connect": [
    "account.updated",
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "charge.refunded",
    "charge.dispute.created",
  ],
} as const;

export async function stripeRouting(
  api: Stripe | undefined,
  origin: string | undefined,
) {
  const result = { stripe: false, "stripe-connect": false };
  if (!api || !origin?.startsWith("https://")) return result;
  try {
    const page = await api.webhookEndpoints.list(
      { limit: 100 },
      { timeout: 6000, maxNetworkRetries: 0 },
    );
    for (const key of Object.keys(routes) as (keyof typeof routes)[]) {
      result[key] = page.data.some(
        (endpoint) =>
          endpoint.livemode &&
          endpoint.status === "enabled" &&
          endpoint.url === origin + "/api/webhooks/" + key &&
          (endpoint.enabled_events.includes("*") ||
            routes[key].every((event) =>
              endpoint.enabled_events.includes(event),
            )),
      );
    }
  } catch (error) {
    reportFailure("launch.stripeRouting", error);
  }
  return result;
}

// A sending-only key cannot inspect webhook settings. Keep that case distinct
// from a successful lookup that found incomplete subscriptions.
export async function resendRouting(
  env: Record<string, string | undefined> = process.env,
  send: typeof fetch = fetch,
) {
  if (!env.RESEND_API_KEY || !env.APP_URL?.startsWith("https://"))
    return "unconfigured";
  try {
    const response = await send("https://api.resend.com/webhooks?limit=100", {
      headers: { Authorization: "Bearer " + env.RESEND_API_KEY },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
      redirect: "error",
    });
    if (response.status === 401 || response.status === 403)
      return "verify in Resend";
    if (!response.ok) return "unavailable";
    const page = await response.json();
    if (!Array.isArray(page?.data)) return "unavailable";
    for (const hook of page.data) {
      if (
        hook?.endpoint !== env.APP_URL + "/api/webhooks/resend" ||
        hook.status !== "enabled"
      )
        continue;
      if (
        Array.isArray(hook.events) &&
        hook.events.includes("email.bounced") &&
        hook.events.includes("email.complained")
      )
        return "matching";
    }
    return page.has_more ? "verify in Resend" : "missing or incomplete";
  } catch (error) {
    reportFailure("launch.resendRouting", error);
    return "unavailable";
  }
}
