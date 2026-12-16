import Link from "next/link";
import { elitePlan } from "@/lib/agency";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { workspacePage } from "@/lib/site-metadata";
import { cookies } from "next/headers";
import { affiliate } from "@/lib/commerce/partners";
import { billing, plans, purchasePlan } from "@/lib/commerce/plans";
import { stripe } from "@/lib/commerce/payments";
import { redirect } from "next/navigation";
import { context } from "@/lib/context";
import { content } from "@/lib/db/content";
import Shell from "@/app/shell";
import { clearExamples } from "../create";
export const metadata = workspacePage("Plan and Credits");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const s = await context(),
    db = content(s.userId, s.id),
    { balance, events, held } = await db.ledger();
  const id = s.id,
    info = await billing(s.userId, id),
    enabled = !!(stripe() && process.env.STRIPE_WEBHOOK_SECRET);
  async function buy(form: FormData) {
    "use server";
    return track("action.billing.buy", async () => {
      const c = await context(id);
      const url = await purchasePlan(
        c.userId,
        id,
        String(form.get("key")),
        undefined,
        await affiliate((await cookies()).get("partner")?.value),
      ).catch((failure: unknown) => {
        reportFailure("billing.session", failure);
        return null;
      });
      redirect(url || "/billing?error=yes");
    });
  }
  return (
    <Shell active="/billing">
      <div className="eyebrow">Setup</div>
      <h1>Credits and preferences</h1>
      <section id="elite" className="panel fields mb-6">
        <div className="eyebrow blue">Elite Agency · per workspace</div>
        <h2>$599 monthly or $5,990 annually</h2>
        <p>
          Manage all profiles in a shared production queue, check weekly
          targets, flag unapproved dates and download a separate 30-day approved
          calendar per client.
        </p>
        <p className="hint">
          USD. Includes 3,000 credits per paid month or 36,000 per paid year.
          Credits arrive after payment. Client teams that need separate access
          require separate workspaces.
        </p>
        {s.role !== "member" && (
          <Link href="/agency" className="blue">
            Open Agency desk →
          </Link>
        )}
        {(!enabled ||
          !plans().some((p) => p.configured && elitePlan(p.key))) && (
          <small>Planned pricing. Elite checkout is unavailable.</small>
        )}
      </section>
      <section className="panel fields mb-6">
        <div className="row">
          <h2>
            Plan ·{" "}
            {elitePlan(info?.plan ?? null)?.label ||
              info?.plan ||
              "Free templates"}
          </h2>
          <span>{info?.status}</span>
        </div>
        {!enabled && (
          <p>
            Stripe checkout is off. You can still create and export templates.
          </p>
        )}
        {(await searchParams).error && (
          <p role="alert">
            Checkout unavailable. Check your current plan or wait for a pending
            checkout to expire.
          </p>
        )}
        {s.role === "owner" && enabled && (
          <form action={buy} className="fields">
            {info?.customer && (
              <button name="key" value="manage" disabled={!enabled}>
                Manage subscription
              </button>
            )}
            {plans().map((p) => (
              <div className="row" key={p.key}>
                <strong>{p.name}</strong>
                <span>
                  {p.configured
                    ? p.credits +
                      " credits" +
                      (p.pack ? "" : " per billing period")
                    : "Unavailable"}
                </span>
                <button
                  disabled={
                    !enabled ||
                    !p.configured ||
                    (!p.pack &&
                      !!info?.subscription &&
                      !["canceled", "incomplete_expired"].includes(info.status))
                  }
                  name="key"
                  value={p.key}
                >
                  {p.pack
                    ? "Top up"
                    : info?.subscription
                      ? "Choose plan"
                      : "Start 7-day trial"}
                </button>
              </div>
            ))}
          </form>
        )}
      </section>
      <div className="columns">
        <section className="panel">
          <h2>{balance} credits</h2>
          <p>
            Templates and PNG exports are free. AI actions reserve credits
            before a request and refund them on failure.
          </p>
          {held > 0 && (
            <p role="status">
              {held} credits reserved for requests in progress. If a request
              stops responding, check again after three minutes to release the
              reservation.
            </p>
          )}
          {!events.length
            ? "No transactions yet."
            : events.map((e) => (
                <div className="row py-2" key={e.id}>
                  <span>
                    {e.createdAt.toISOString().slice(0, 10)} · {e.kind}
                  </span>
                  {e.amount}
                </div>
              ))}
        </section>
        <section className="panel">
          <h2>Editorial memory</h2>
          <p>
            When learning is enabled in Train your voice, recent saved rewrites
            become examples for future drafts in this brand. Clearing examples
            keeps version history.
          </p>
          {s.role !== "member" && (
            <form action={clearExamples.bind(null, s.id)}>
              <button className="secondary">Clear saved examples</button>
            </form>
          )}
          <div className="eyebrow">
            {(await db.examples()).length} current examples
          </div>
        </section>
      </div>
    </Shell>
  );
}
