import { mailWebhookReady } from "./mail-events";
import { runtimeChecks } from "./deployment";
import { configured } from "./ai/provider";
import { campaignReady, deliveryReady } from "./commerce/mail";
import { canSell, stripe } from "./commerce/payments";
import { plans } from "./commerce/plans";
import { config } from "./instagram";
import { enabled } from "./publication";
import { validHost } from "./hostname";

// Return only fixed labels and booleans. Never serialize configuration values.
export function readiness() {
  const env = process.env;
  const inbox =
    !!config() &&
    env.INSTAGRAM_INBOX === "true" &&
    !!env.META_WEBHOOK_VERIFY_TOKEN;
  const send = inbox && env.INSTAGRAM_SEND === "true";
  const auto = send && env.INSTAGRAM_AUTOMATIC === "true" && configured();
  return [
    ...runtimeChecks(),
    { label: "AI writing", ok: configured() },
    {
      label: "Instagram login and insights",
      ok: !!config() && env.INSTAGRAM_INSIGHTS === "true",
    },
    { label: "Instagram publishing", ok: enabled() },
    { label: "Comments and inbox history", ok: inbox },
    { label: "Assisted private replies", ok: send },
    { label: "Automatic sales replies", ok: auto },
    {
      label: "Public keyword acknowledgements",
      ok:
        send &&
        env.INSTAGRAM_AUTOMATIC === "true" &&
        env.INSTAGRAM_PUBLIC_REPLIES === "true",
    },
    {
      label: "Resend bounce and complaint signing key",
      ok: mailWebhookReady(),
    },
    { label: "Scheduled newsletters", ok: campaignReady() },
    { label: "Receipts and subscriber emails", ok: deliveryReady() },
    { label: "Stripe Connect checkout", ok: canSell() },
    {
      label: "Subscription checkout",
      ok:
        !!stripe() &&
        !!env.STRIPE_WEBHOOK_SECRET &&
        plans().some((p) => p.configured && !p.pack),
    },
    {
      label: "Storefront DNS target",
      ok: validHost(env.STOREFRONT_CNAME || ""),
    },
  ];
}
