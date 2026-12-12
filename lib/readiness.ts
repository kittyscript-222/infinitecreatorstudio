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
  const validOrigin = () => {
    try {
      const url = new URL(env.APP_URL!);
      return (
        url.origin === env.APP_URL &&
        url.protocol === "https:" &&
        !!env.ADMIN_HOST &&
        env.ADMIN_HOST !== url.host &&
        validHost(env.ADMIN_HOST)
      );
    } catch {
      return false;
    }
  };
  const inbox =
    !!config() &&
    env.INSTAGRAM_INBOX === "true" &&
    !!env.META_WEBHOOK_VERIFY_TOKEN;
  const send = inbox && env.INSTAGRAM_SEND === "true";
  const auto = send && env.INSTAGRAM_AUTOMATIC === "true" && configured();
  const secrets = [
    env.AUTH_SECRET,
    env.DELIVERY_SECRET,
    env.MEDIA_SIGNING_KEY,
    env.TOKEN_ENCRYPTION_KEY,
  ].filter(Boolean);
  return [
    { label: "Separate HTTPS studio and admin hosts", ok: validOrigin() },
    {
      label: "Session secret and isolated signing keys",
      ok:
        (env.AUTH_SECRET?.length || 0) >= 32 &&
        new Set(secrets).size === secrets.length,
    },
    {
      label: "Local mailbox disabled and login email configured",
      ok:
        env.LOCAL_MAILBOX !== "true" &&
        !!env.EMAIL_FROM &&
        !!env.RESEND_API_KEY &&
        env.EMAIL_DOMAIN_VERIFIED === "true",
    },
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
