import {
  invitation,
  bindInvitation,
  starting,
  lastClosed,
} from "./intro-binding";
import { createHash, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { reserve } from "../db/limits";
import { z } from "zod";
import { allowed, loginOptions } from "../auth/access";
import { db, identify, provisionIn, scopedDb } from "../db/scoped";
import {
  introMatches,
  passMatches,
  passPlan,
  passOffer,
  passCents,
  introPlan,
  liveStripe,
} from "./studio-intro";
import { stripe } from "./payments";
import {
  billingCustomer,
  plans,
  matchesProduct,
  canSubscribe,
  pendingCheckout,
  type Billing,
} from "./plans";

const studioPrice = () =>
  plans().find((p) => p.key === introPlan && p.configured)?.price;
const digest = (text: string) => createHash("sha256").update(text).digest();
function invitationMode() {
  return (
    process.env.APP_URL !== "https://www.infinitecreatorstudio.io" ||
    liveStripe()
  );
}
export function privateCheckoutEnabled() {
  return !!(
    invitationMode() &&
    process.env.DAN_CHECKOUT_PASSCODE &&
    process.env.STRIPE_WEBHOOK_SECRET &&
    studioPrice() &&
    stripe()
  );
}

// Both paths share the same global attempt limit and single-use payment ledger.
async function checkCode(
  identity: string,
  code: unknown,
  api: ReturnType<typeof stripe>,
) {
  const priceId = studioPrice();
  const secret = process.env.DAN_CHECKOUT_PASSCODE;
  if (
    !invitationMode() ||
    !secret ||
    !priceId ||
    !api ||
    !process.env.STRIPE_WEBHOOK_SECRET ||
    !process.env.APP_URL?.startsWith("https://")
  )
    return { error: "offline" } as const;
  if (
    !(await reserve("privateCheckout", identity)) ||
    !(await reserve("privateCheckoutTotal", "dan"))
  )
    return { error: "limit" } as const;
  if (
    typeof code !== "string" ||
    code.length > 128 ||
    !timingSafeEqual(digest(code), digest(secret))
  )
    return { error: "denied" } as const;
  return { priceId, api } as const;
}

export async function guestCheckout(
  address: unknown,
  code: unknown,
  api = stripe(),
) {
  const parsed = z
    .email()
    .max(254)
    .safeParse(typeof address === "string" ? address.trim().toLowerCase() : "");
  if (!parsed.success) return { error: "invite" } as const;
  const email = parsed.data;
  const checked = await checkCode("guest:" + email, code, api);
  if ("error" in checked) return checked;
  if (!allowed(email)) return { error: "invite" } as const;

  // Pick only the invited address's own personal workspace. Never take a
  // workspace ID from the browser or treat payment as identity verification.
  const account = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${"password:" + email},0))`,
    );
    const [existing] = (
      await tx.execute<{ id: string; disabled: boolean }>(
        sql`select id,disabled from users where email=${email} for update`,
      )
    ).rows;
    if (!existing) {
      // An unverified owner must be able to set up a password after paying.
      if (!loginOptions().email) return;
      const { person, id } = await provisionIn(tx, email, null, null);
      return { user: person.id, workspace: id };
    }
    if (existing.disabled) return;
    await identify(tx, existing.id);
    const rows = (
      await tx.execute<{
        id: string;
      }>(sql`select w.id from workspaces w join memberships m on m.workspace_id=w.id
      where m.user_id=${existing.id} and w.created_by=${existing.id} and m.role='owner' limit 2`)
    ).rows;
    if (rows.length === 1) return { user: existing.id, workspace: rows[0].id };
  });
  if (!account) return { error: "invite" } as const;
  return openPass(
    account.user,
    account.workspace,
    checked.api,
    checked.priceId,
    email,
  );
}

export async function privateCheckout(
  user: string,
  workspace: string,
  code: unknown,
  api = stripe(),
) {
  const { run } = scopedDb(user, workspace);
  const owner = await run(
    async (tx, role) =>
      role === "owner" &&
      !!(
        await tx.execute(
          sql`select from users where id=${user} and email_verified is not null`,
        )
      ).rowCount,
  );
  if (!owner) return { error: "owner" } as const;
  const checked = await checkCode(user, code, api);
  if ("error" in checked) return checked;
  return openPass(user, workspace, checked.api, checked.priceId);
}

async function openPass(
  user: string,
  workspace: string,
  api: NonNullable<ReturnType<typeof stripe>>,
  priceId: string,
  guestEmail?: string,
) {
  const { run } = scopedDb(user, workspace);
  const info = await run(async (tx, role) => {
    if (role !== "owner") return;
    if (
      guestEmail &&
      !(
        await tx.execute(
          sql`select from users where id=${user} and email=${guestEmail} and not disabled`,
        )
      ).rowCount
    )
      return;
    await tx.execute(
      sql`insert into accounts_billing(workspace_id) values(${workspace}) on conflict do nothing`,
    );
    const row = (
      await tx.execute<Billing>(
        sql`select * from accounts_billing where workspace_id=${workspace}`,
      )
    ).rows[0];
    if (!row) return;
    return {
      ...row,
      ...(await invitation(tx, workspace)),
      lastClosed: await lastClosed(tx, workspace),
    };
  });
  if (!info || info.intro_subscription || info.intro_payment)
    return { error: "claimed" } as const;
  if (
    pendingCheckout(info) ||
    (info.subscription &&
      !["canceled", "incomplete_expired"].includes(info.status))
  )
    return { error: "plan" } as const;
  const price = await api.prices.retrieve(priceId, { expand: ["product"] });
  if (
    !matchesProduct(introPlan, price, liveStripe()) ||
    typeof price.product === "string"
  )
    return { error: "offline" } as const;
  // Never hand a guest a signed-in customer's saved billing details.
  if (guestEmail && info.customer) {
    const existing = await api.customers.retrieve(info.customer);
    if (
      existing.deleted ||
      existing.email !== guestEmail ||
      existing.metadata?.guest_pass !== passOffer ||
      existing.metadata.workspace_id !== workspace ||
      existing.invoice_settings?.default_payment_method ||
      existing.default_source
    )
      return { error: "invite" } as const;
  }
  const customer = await billingCustomer(
    user,
    workspace,
    api,
    info.customer,
    guestEmail,
  );
  if (!customer || !(await canSubscribe(api, customer)))
    return { error: "plan" } as const;
  // Reserve the unique slot before creating a Stripe session. A retry after
  // a dropped response reuses the same Stripe idempotency key.
  const bind = (expected: string | null, next: string | null) =>
    run(
      async (tx, role) =>
        role === "owner" &&
        bindInvitation(tx, workspace, customer, expected, next),
    );
  const previous =
    info.intro_session === starting ? null : (info.intro_session ?? null);
  if (!previous && !(await bind(null, starting)))
    return { error: "claimed" } as const;
  let reserved = false;
  try {
    const back = process.env.APP_URL + "/checkout/dan";
    let old = previous ? await api.checkout.sessions.retrieve(previous) : null;
    if (old) {
      if (old.id !== previous) return { error: "offline" } as const;
      if (guestEmail && old.metadata?.guest_pass !== passOffer)
        return { error: "invite" } as const;
      if (introMatches(old, workspace, customer)) {
        // A link issued before the switch must never resume a subscription.
        if (old.status === "open")
          old = await api.checkout.sessions.expire(old.id);
        if (old.status !== "expired") return { error: "claimed" } as const;
      } else if (!passMatches(old, workspace, customer)) {
        return { error: "offline" } as const;
      }
      if (old.status === "complete") return { error: "pending" } as const;
    }
    const metadata = {
      plan: passPlan,
      workspace_id: workspace,
      offer: passOffer,
      ...(guestEmail ? { guest_pass: passOffer } : {}),
    };
    const session =
      old && old.status !== "expired"
        ? old
        : await api.checkout.sessions.create(
            {
              mode: "payment",
              customer,
              client_reference_id: workspace,
              metadata,
              invoice_creation: { enabled: true, invoice_data: { metadata } },
              line_items: [
                {
                  price_data: {
                    currency: "usd",
                    unit_amount: passCents,
                    product: price.product.id,
                  },
                  quantity: 1,
                },
              ],
              success_url: back + "?checkout=returned",
              cancel_url: back,
            },
            {
              idempotencyKey:
                passOffer +
                "-" +
                workspace +
                "-" +
                (previous ?? info.lastClosed ?? "first"),
            },
          );
    if (
      !passMatches(session, workspace, customer) ||
      session.status !== "open" ||
      session.payment_status !== "unpaid" ||
      !session.url?.startsWith("https://checkout.stripe.com/")
    )
      return { error: "offline" } as const;
    reserved = await bind(previous ?? starting, session.id);
    return reserved
      ? ({ url: session.url } as const)
      : ({ error: "claimed" } as const);
  } finally {
    // A provider failure must not strand a workspace in checkout. Never
    // release a real session, even if another request just bound one.
    if (!previous && !reserved) await bind(starting, null);
  }
}
