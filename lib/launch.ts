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
  if (!api || !entries.some((plan) => !plan.pack)) return false;
  try {
    for (const plan of entries) {
      if (!plan.configured || !plan.price) return false;
      const price = await api.prices.retrieve(plan.price);
      if (!price.livemode || !matchesPrice(plan.key, price)) return false;
    }
    return true;
  } catch {
    return false;
  }
}
