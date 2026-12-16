import { sql } from "drizzle-orm";
import { tierFor, monthlyPlans } from "../pricing";
import { scopedDb, type Tx } from "./scoped";
export async function limits(tx: Tx, workspace: string) {
  const [record] = (
    await tx.execute<{ plan: string | null; active: boolean }>(
      sql`select plan, (status in ('active','trialing') and valid_until>now() and subscription is not null) as active from accounts_billing where workspace_id=${workspace}`,
    )
  ).rows;
  const tier = record?.active ? tierFor(record.plan) : undefined;
  if (tier) return { ...tier, portal: tier === monthlyPlans.ELITE_MONTH };
  // Preserve the invitation-only rehearsal while billing is disabled.
  return process.env.BILLING_REQUIRED === "true" || record?.plan
    ? { brands: 1, automatic: false, portal: false }
    : { brands: 15, automatic: true, portal: false };
}
export function workspaceLimits(user: string, id: string) {
  return scopedDb(user, id).run((tx) => limits(tx, id));
}
