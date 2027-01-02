import { sql } from "drizzle-orm";
import type { Tx } from "../db/scoped";
import { introOffer } from "./studio-intro";

// The Stripe ledger already holds workspace-scoped payment markers. Its
// globally unique primary key also serializes the one invitation across
// workspaces, while row-level security keeps each customer's IDs private.
// Never store a checkout URL, passcode or customer details here.
const slot = "invitation:" + introOffer;
const session = slot + ":session:";
const closed = slot + ":closed:";
const payment = slot + ":payment:";
const subscription = slot + ":subscription:";
export const starting = "starting";

// A fresh checkout after a failed payment must not replay the previous
// Stripe idempotency key, even when the same workspace signs in again.
export async function lastClosed(tx: Tx, workspace: string) {
  return (
    await tx.execute<{
      id: string;
    }>(sql`select substr(event,${closed.length + 1}::int) as id
    from stripe_events where workspace_id=${workspace} and starts_with(event,${closed})
    order by created_at desc limit 1`)
  ).rows[0]?.id;
}

export async function closeUnpaid(
  tx: Tx,
  workspace: string,
  customer: string,
  sessionId: string,
) {
  const state = await lockBilling(tx, workspace, customer);
  if (
    !state ||
    !sessionId ||
    state.intro_payment ||
    state.intro_subscription ||
    state.intro_session !== sessionId ||
    sessionId === starting
  )
    return;
  await tx.execute(
    sql`insert into stripe_events (event,workspace_id) values (${closed + sessionId},${workspace}) on conflict do nothing`,
  );
  await tx.execute(
    sql`delete from stripe_events where workspace_id=${workspace} and event in (${session + sessionId},${slot})`,
  );
}

export async function invitation(tx: Tx, workspace: string) {
  const [row] = (
    await tx.execute<{
      intro_session: string;
      intro_payment: string | null;
      intro_subscription: string | null;
    }>(sql`select
    coalesce((select substr(event,${session.length + 1}::int) from stripe_events
      where workspace_id=${workspace} and starts_with(event,${session})),${starting}) as intro_session,
    (select substr(event,${payment.length + 1}::int) from stripe_events
      where workspace_id=${workspace} and starts_with(event,${payment})) as intro_payment,
    (select substr(event,${subscription.length + 1}::int) from stripe_events
      where workspace_id=${workspace} and starts_with(event,${subscription})) as intro_subscription
    from stripe_events where event=${slot} and workspace_id=${workspace}`)
  ).rows;
  return (
    row ?? {
      intro_session: null,
      intro_subscription: null,
      intro_payment: null,
    }
  );
}

// Lock first, then read the ledger in a fresh statement so simultaneous
// monthly and private checkouts cannot both win a workspace.
export async function lockBilling(tx: Tx, workspace: string, customer: string) {
  const result =
    await tx.execute(sql`select 1 from accounts_billing where workspace_id=${workspace}
    and customer=${customer} for update`);
  if (!result.rowCount) return;
  return invitation(tx, workspace);
}

export async function bindInvitation(
  tx: Tx,
  workspace: string,
  customer: string,
  expected: string | null,
  next: string | null,
) {
  const state = await lockBilling(tx, workspace, customer);
  if (!state || state.intro_subscription || state.intro_payment) return false;
  if (state.intro_session === next) return true;
  if (state.intro_session !== expected) return false;
  if (next === starting) {
    const eligible = await tx.execute(sql`select 1 from accounts_billing
      where workspace_id=${workspace} and (subscription is null or status in ('canceled','incomplete_expired'))
      and (checkout_until is null or checkout_until<=now())`);
    if (!eligible.rowCount) return false;
    return (
      (
        await tx.execute(sql`insert into stripe_events (event,workspace_id)
      values (${slot},${workspace}) on conflict do nothing`)
      ).rowCount === 1
    );
  }
  if (next === null) {
    if (expected !== starting) return false;
    return (
      (
        await tx.execute(
          sql`delete from stripe_events where workspace_id=${workspace} and event=${slot}`,
        )
      ).rowCount === 1
    );
  }
  if (!expected) return false;
  if (expected !== starting)
    await tx.execute(
      sql`delete from stripe_events where workspace_id=${workspace} and event=${session + expected}`,
    );
  await tx.execute(
    sql`insert into stripe_events (event,workspace_id) values (${session + next},${workspace})`,
  );
  return true;
}

export async function confirmInvitation(
  tx: Tx,
  workspace: string,
  sub: string,
) {
  // Called in the same transaction as the locked checkout and payment event.
  await tx.execute(
    sql`insert into stripe_events (event,workspace_id) values (${subscription + sub},${workspace})`,
  );
}

export async function confirmPass(tx: Tx, workspace: string, intent: string) {
  await tx.execute(
    sql`insert into stripe_events (event,workspace_id) values (${payment + intent},${workspace})`,
  );
}

// Used only by the verified claim transaction. The global unique slot is
// inserted again for the recipient before this transaction commits.
export async function releaseGuestInvoice(
  tx: Tx,
  workspace: string,
  customer: string,
  invoice: string,
) {
  const state = await lockBilling(tx, workspace, customer);
  if (
    !state ||
    state.intro_payment ||
    state.intro_subscription ||
    state.intro_session !== invoice ||
    !invoice.startsWith("in_")
  )
    return false;
  const result = await tx.execute(
    sql`delete from stripe_events where workspace_id=${workspace} and event in (${slot},${session + invoice})`,
  );
  if (result.rowCount !== 2) throw Error("Incomplete invoice binding");
  return true;
}
