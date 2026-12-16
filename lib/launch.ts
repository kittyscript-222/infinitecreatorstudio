import { resendRouting, stripeRouting } from "./provider-routing";
import { monthlyPlans } from "./pricing";
import { config } from "./instagram";
import { callbackStatus } from "./instagram-callback";
import { trendingVideos } from "./trend-signals";
import { reportFailure } from "./failures";
import { accessPolicy } from "./auth/access";
import { jobs } from "./db/worker";
import { plans, matchesPrice } from "./commerce/plans";
import { stripe } from "./commerce/payments";

type Heartbeat = {
  task: string;
  completed: Date | null;
  failures: number;
  status: string;
};

// This is a stricter commercial launch check. Never run it on health probes.
// A job that has only claimed its first lease has yet to prove it can complete.
export function publicLaunchChecks(
  rows: Heartbeat[],
  env: Record<string, string | undefined> = process.env,
  now = Date.now(),
) {
  const required = jobs.filter((job) => {
    switch (job.name) {
      case "audience":
        return env.KIT_SYNC === "true";
      case "retention":
        return (
          env.STUDIO_WORKERS?.split(",").some(
            (task) => task.trim() === "retention",
          ) ?? false
        );
      case "refresh":
        return !env.META_LOGIN_CONFIG_ID;
      default:
        return true;
    }
  });
  return [
    {
      label: "Open workspace registration",
      ok: env.STUDIO_ACCESS === "open" && accessPolicy(env).mode === "open",
    },
    {
      label:
        "Live Stripe key format and separate platform and Connect signing secrets",
      ok:
        env.STRIPE_ENABLED === "true" &&
        /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY ?? "") &&
        !!env.STRIPE_WEBHOOK_SECRET &&
        !!env.STRIPE_CONNECT_WEBHOOK_SECRET &&
        env.STRIPE_WEBHOOK_SECRET !== env.STRIPE_CONNECT_WEBHOOK_SECRET,
    },
    {
      label: "Paid workspace access enforced",
      ok: env.BILLING_REQUIRED === "true",
    },
    ...required.map(({ name, seconds }) => {
      const row = rows.find((r) => r.task === name);
      const age = row?.completed ? now - row.completed.getTime() : Infinity;
      return {
        label: "Recent successful worker run · " + name,
        ok:
          !!row &&
          row.failures === 0 &&
          ["Running", "Last run succeeded"].includes(row.status) &&
          age >= 0 &&
          age <= (seconds + 120) * 1000,
      };
    }),
  ];
}

export async function catalogReady(api = stripe()) {
  const entries = plans().filter((plan) => !!plan.price);
  if (
    !api ||
    !Object.keys(monthlyPlans).every((key) =>
      entries.some((p) => p.key === key && p.configured),
    )
  )
    return false;
  try {
    const checks = await Promise.all(
      entries.map(async (plan) => {
        if (!plan.configured || !plan.price) return false;
        const price = await api.prices.retrieve(
          plan.price,
          { expand: ["product"] },
          {
            timeout: 6000,
            maxNetworkRetries: 0,
          },
        );
        return (
          price.livemode &&
          typeof price.product === "object" &&
          price.product &&
          !price.product.deleted &&
          price.product.active &&
          matchesPrice(plan.key, price)
        );
      }),
    );
    return checks.every(Boolean);
  } catch (error) {
    reportFailure("launch.catalog", error);
    return false;
  }
}

// Run only on explicit operator request. Never return provider payloads.
export async function providerChecks() {
  const ig = config();
  const [routing, mail, catalog, callback, videos] = await Promise.all([
    stripeRouting(stripe(), process.env.APP_URL),
    resendRouting(),
    catalogReady(),
    ig
      ? callbackStatus(
          process.env.APP_URL!,
          ig.client_id,
          ig.version,
          ig.secret,
        )
      : "unavailable",
    trendingVideos(),
  ]);
  return [
    {
      label:
        "Stripe · All three live monthly prices and any configured extras match",
      ok: catalog,
    },
    {
      label: "Stripe · Live billing endpoint and subscription events",
      ok: routing.stripe,
    },
    {
      label: "Stripe · Live Connect endpoint and payment events",
      ok: routing["stripe-connect"],
    },
    {
      label: "Resend · Bounce and complaint endpoint · " + mail,
      ok: mail === "matching",
    },
    {
      label: "Instagram · Messages and comments webhook · " + callback,
      ok: callback === "active matching both",
    },
    {
      label: "YouTube · Popular videos available (up to one hour cached)",
      ok: !!videos?.length,
    },
  ];
}
