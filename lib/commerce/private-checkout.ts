import {
  invitation,
  bindInvitation,
  starting,
  lastClosed,
} from "./intro-binding";
import { createHash, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { reserve } from "../db/limits";
import { scopedDb } from "../db/scoped";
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

export async function privateCheckout(
  user: string,
  workspace: string,
  code: unknown,
  api = stripe(),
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
  if (
    !(await reserve("privateCheckout", user)) ||
    !(await reserve("privateCheckoutTotal", "dan"))
  )
    return { error: "limit" } as const;
  if (
    typeof code !== "string" ||
    code.length > 128 ||
    !timingSafeEqual(digest(code), digest(secret))
  )
    return { error: "denied" } as const;
  const info = await run(async (tx, role) => {
    if (role !== "owner") return;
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
  const customer = await billingCustomer(user, workspace, api, info.customer);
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
