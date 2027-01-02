import { sql } from "drizzle-orm";
import { tierFor, monthlyPlans } from "../pricing";
import { scopedDb, type Tx } from "./scoped";
export async function subscription(tx: Tx, workspace: string) {
  const [record] = (
    await tx.execute<{ plan: string | null; active: boolean; linked: boolean }>(
      sql`select plan, subscription is not null as linked, (valid_until>now() and (
        (status in ('active','trialing') and subscription is not null) or
        (plan='STUDIO_PASS' and status='paid' and subscription is null)
      )) as active from accounts_billing where workspace_id=${workspace}`,
    )
  ).rows;
  const tier = record?.active ? tierFor(record.plan) : undefined;
  return { tier, hasPlan: !!record?.plan || !!record?.linked };
}
// Public, hosted workspaces cannot silently inherit private rehearsal privileges
// when a billing flag is missing. Local rehearsals still work without Stripe.
export function requiresPlan(
  hasPlan: boolean,
  env: Record<string, string | undefined> = process.env,
) {
  const hosted =
    env.VERCEL_ENV === "production" || env.APP_URL?.startsWith("https://");
  return (
    hasPlan ||
    env.BILLING_REQUIRED === "true" ||
    (!!hosted && env.STUDIO_ACCESS === "open")
  );
}

export async function limits(tx: Tx, workspace: string) {
  const { tier, hasPlan } = await subscription(tx, workspace);
  if (tier) return { ...tier, portal: tier === monthlyPlans.ELITE_MONTH };
  // Preserve the invitation-only rehearsal while billing is disabled.
  return requiresPlan(hasPlan)
    ? { brands: 1, automatic: false, portal: false }
    : { brands: 15, automatic: true, portal: false };
}
export function workspaceLimits(user: string, id: string) {
  return scopedDb(user, id).run((tx) => limits(tx, id));
}
