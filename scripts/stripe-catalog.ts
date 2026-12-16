import Stripe from "stripe";
import { monthlyCatalog, preparePrices } from "../lib/commerce/catalog";
async function main() {
  const flags = process.argv.slice(2);
  if (flags.some((f) => !["--live", "--apply"].includes(f))) throw Error();
  const live = flags.includes("--live"),
    apply = flags.includes("--apply");
  const key = process.env.STRIPE_SECRET_KEY;
  console.log(
    live ? "Live catalog" : "Test catalog",
    apply ? "· create missing prices" : "· dry run",
  );
  for (const plan of monthlyCatalog)
    console.log(plan.name, "USD", plan.cents / 100, "per month");
  if (!key && !apply) {
    console.log("Offline preview only. No Stripe key configured.");
    return;
  }
  if (!key || !(live ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/).test(key))
    throw Error();
  const results = await preparePrices(
    new Stripe(key, { timeout: 10000, maxNetworkRetries: 1 }),
    live,
    apply,
    process.env,
  );
  for (const [name, value] of Object.entries(results))
    console.log(name + "=" + value);
}
main().catch(() => {
  console.error(
    "Catalog stopped. Check the mode, key permissions and existing plan prices. Run a dry check before retrying.",
  );
  process.exitCode = 1;
});
