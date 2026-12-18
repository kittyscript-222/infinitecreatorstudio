import { AffiliateAvailability } from "@/app/affiliate-availability";
import Link from "next/link";
import { z } from "zod";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import {
  codeSchema,
  managePartner,
  report,
  pageSize,
} from "@/lib/commerce/partners";
import { requireSession } from "@/lib/auth";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { money } from "@/lib/commerce/store";
import { AffiliateForm, CopyLink } from "../affiliate-controls";
import css from "../affiliate.module.css";

const filters = {
  referrals: "Referrals",
  pending: "Pending",
  paid: "Paid",
  review: "Needs review",
  void: "Voided",
  all: "All sales",
};
const pageNumber = z.coerce.number().int().min(0).max(100000).catch(0);
type Params = {
  affiliates?: string;
  directory?: string;
  code?: string;
  status?: string;
  pending?: string;
};
type Data = Awaited<ReturnType<typeof report>>;
function Summary({ rows }: { rows: Data["totals"] }) {
  return rows.map((t) => (
    <div className={css.stats} key={t.currency}>
      <div>
        {t.orders} {t.orders === 1 ? "sale" : "sales"} ·{" "}
        {t.currency.toUpperCase()}
        <strong>{money(t.revenue, t.currency)}</strong>
      </div>
      <div>
        Pending<strong className="blue">{money(t.owed, t.currency)}</strong>
      </div>
      <div>
        Paid<strong>{money(t.paid, t.currency)}</strong>
      </div>
      {!!t.held && (
        <div>
          Disputed<strong>{money(t.held, t.currency)}</strong>
        </div>
      )}
      {!!t.overpaid && (
        <div>
          Overpaid<strong>{money(t.overpaid, t.currency)}</strong>
        </div>
      )}
    </div>
  ));
}
function Pager({
  index,
  more,
  url,
}: {
  index: number;
  more: boolean;
  url: (page: number) => string;
}) {
  if (!index && !more) return null;
  return (
    <div className={css.line}>
      {index > 0 && (
        <Link prefetch={false} href={url(index - 1)}>
          ← Previous
        </Link>
      )}
      <small>Page {index + 1}</small>
      {more && (
        <Link prefetch={false} href={url(index + 1)}>
          Next →
        </Link>
      )}
    </div>
  );
}
async function change(form: FormData) {
  "use server";
  return track("action.ops.partners.change", async () => {
    const user = await requireSession();
    try {
      const result = await managePartner(
        user.id,
        (await headers()).get("host") || "",
        Object.fromEntries(form),
      );
      revalidatePath("/ops");
      return result;
    } catch (error) {
      reportFailure("affiliate.manage", error);
      return {
        error: "Could not save. Refresh the ledger before trying again.",
      };
    }
  });
}
const date = (d: string) =>
  new Date(d).toISOString().slice(0, 16).replace("T", " ") + " UTC";
function Entry({ sale: r }: { sale: Data["sales"][number] }) {
  const eligible = r.affiliate && r.kind !== "store" && r.status !== "none";
  const status =
    r.status === "void"
      ? "Voided"
      : r.disputed
        ? "Disputed"
        : r.paid_amount > r.commission
          ? "Overpaid"
          : r.refunded === r.amount
            ? "Refunded"
            : r.status === "paid"
              ? "Paid"
              : r.status === "pending"
                ? "Pending"
                : "No commission";
  return (
    <article className={css.entry}>
      <div className={css.line}>
        <div>
          <strong>
            {r.affiliate || "Direct"} · {money(r.amount, r.currency)}
          </strong>
          <small>
            {r.kind.replaceAll("_", " ")} · {date(r.created_at)}
          </small>
        </div>
        <span className={css.tag}>
          {status} · {money(r.commission, r.currency)}
        </span>
      </div>
      <small>
        {r.object_id}
        {!!r.refunded && " · Refund " + money(r.refunded, r.currency)}
        {r.checked_at && " · Checked " + date(r.checked_at)}
      </small>
      {r.settled_at && (
        <small>
          {r.status === "paid"
            ? "Paid " + money(r.paid_amount, r.currency)
            : "Voided"}{" "}
          · {r.settlement_ref} · {date(r.settled_at)}
        </small>
      )}
      {r.paid_amount > r.commission && (
        <strong>
          Reconcile {money(r.paid_amount - r.commission, r.currency)} with this
          affiliate.
        </strong>
      )}
      {eligible && r.status !== "void" && (
        <AffiliateForm action={change}>
          <input name="value" type="hidden" value={r.id} />
          <button className="secondary" name="op" value="check">
            Check Stripe
          </button>
        </AffiliateForm>
      )}
      {eligible && r.status === "pending" && (
        <details>
          <summary>Record payout or void</summary>
          <p>
            Check Stripe first. Record only money already sent outside Studio.
            Voiding excludes this commission from earnings.
          </p>
          <AffiliateForm action={change}>
            <input name="value" type="hidden" value={r.id} />
            <input name="amount" type="hidden" value={r.commission} />
            <label>
              Transfer reference or reason for voiding
              <input
                name="reference"
                minLength={3}
                maxLength={100}
                required
                placeholder="No bank details"
              />
            </label>
            {!!r.commission && !r.disputed && r.checked_at && (
              <button name="op" value="paid">
                Record {money(r.commission, r.currency)} paid
              </button>
            )}
            <button className="secondary" name="op" value="void">
              Void commission
            </button>
          </AffiliateForm>
        </details>
      )}
    </article>
  );
}
export default async function Partners({
  actor,
  host,
  params,
}: {
  actor: string;
  host: string;
  params: Params;
}) {
  const code = codeSchema.catch("").parse(params.code),
    page = pageNumber.parse(params.affiliates),
    directory = pageNumber.parse(params.directory),
    pending = params.pending === "1" && !code,
    status = z
      .enum(["referrals", "pending", "paid", "review", "void", "all"])
      .catch("referrals")
      .parse(params.status);
  const { partners, totals, sales, overview } = await report(actor, host, {
    code,
    page,
    directory,
    pending,
    status,
  });
  const url = (next: Params) =>
    "/ops?" +
    new URLSearchParams({
      affiliates: "0",
      code,
      status,
      directory: String(directory),
      pending: pending ? "1" : "0",
      ...next,
    });
  return (
    <>
      <h1>Affiliate program</h1>
      <div className={css.program}>
        <header className={css.banner}>
          <div>
            <small>Commission per sale</small>
            <strong>20%</strong>
          </div>
          <div>
            <small>Active affiliates</small>
            <strong>{overview.active}</strong>
          </div>
          <div>
            <small>Accepted visits · 30 days</small>
            <strong>{overview.clicks}</strong>
          </div>
          <div>
            <small>Awaiting review</small>
            <strong>{overview.pending}</strong>
          </div>
        </header>
        <AffiliateAvailability />
        <section className="panel">
          <h2>{code ? code + " · Earnings" : "Program earnings"}</h2>
          <p>
            Paid plans, renewals and credit packs earn 20% after refunds. Store
            orders are excluded. Pausing stops new commissions, including
            renewals. Existing balances stay on record.
          </p>
          <Summary rows={totals.filter((t) => !t.affiliate)} />
          {!totals.some((t) => !t.affiliate) && (
            <div className="inset">
              No referral sales yet. Approve an application or add an affiliate
              to share a link.
            </div>
          )}
          {code && <Link href="/ops?affiliates=0">Show all affiliates →</Link>}
        </section>
        <section className="panel" id="directory">
          <div className={css.line}>
            <h2>Affiliate directory</h2>
            <Link
              prefetch={false}
              href={
                pending
                  ? "/ops?affiliates=0#directory"
                  : "/ops?affiliates=0&pending=1#directory"
              }
            >
              {pending
                ? "All affiliates"
                : "Review applications (" + overview.pending + ")"}
            </Link>
          </div>
          <details className="inset">
            <summary>Add an approved affiliate</summary>
            <p>
              Use their Studio email so they can see their link in Billing. This
              activates the link immediately.
            </p>
            <AffiliateForm action={change}>
              <label>
                Affiliate email
                <input type="email" name="email" maxLength={254} required />
              </label>
              <label>
                Referral code
                <input
                  required
                  name="value"
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  minLength={3}
                  maxLength={40}
                  placeholder="your-name"
                  title="Lowercase letters, numbers and single hyphens"
                />
              </label>
              <button name="op" value="create">
                Add affiliate
              </button>
            </AffiliateForm>
          </details>
          {!partners.length && (
            <p>
              {pending
                ? "No applications to review."
                : "No affiliates here yet."}
            </p>
          )}
          {partners.slice(0, pageSize).map((p) => (
            <article key={p.code} className={css.entry}>
              <div className={css.line}>
                <div>
                  <strong>
                    {p.code} ·{" "}
                    {p.active
                      ? "Active"
                      : p.decision === "approved"
                        ? "Paused"
                        : p.decision === "pending"
                          ? "Awaiting review"
                          : "Declined"}
                  </strong>
                  <small>
                    {p.contact} · {p.clicks} accepted{" "}
                    {p.clicks === 1 ? "visit" : "visits"} in 30 days
                  </small>
                </div>
                <AffiliateForm action={change}>
                  <input name="value" type="hidden" value={p.code} />
                  {p.decision === "approved" ? (
                    <button
                      className="secondary"
                      name="op"
                      value={p.active ? "pause" : "resume"}
                    >
                      {p.active ? "Pause" : "Resume"}
                    </button>
                  ) : (
                    <>
                      <button name="op" value="approve">
                        Approve
                      </button>
                      {p.decision === "pending" && (
                        <button name="op" className="secondary" value="decline">
                          Decline
                        </button>
                      )}
                    </>
                  )}
                </AffiliateForm>
              </div>
              {p.active && (
                <CopyLink link={process.env.APP_URL + "/?aff=" + p.code} />
              )}
              {!code && p.decision === "approved" && (
                <>
                  <Summary
                    rows={totals.filter((t) => t.affiliate === p.code)}
                  />
                  <Link
                    prefetch={false}
                    href={"/ops?affiliates=0&code=" + p.code + "#ledger"}
                  >
                    View sales →
                  </Link>
                </>
              )}
            </article>
          ))}
          <Pager
            index={directory}
            more={partners.length > pageSize}
            url={(n) => url({ directory: String(n) }) + "#directory"}
          />
        </section>
        <section className="panel" id="ledger">
          <h2>{code ? code + " · Sales" : "Sales ledger"}</h2>
          <p>
            Check Stripe for refunds and disputes before paying an affiliate.
            This ledger records external payouts. It never moves money.
          </p>
          <nav className={css.tabs} aria-label="Filter sales">
            {Object.entries(filters).map(([key, label]) => (
              <Link
                key={key}
                prefetch={false}
                aria-current={key === status ? "page" : undefined}
                href={url({ status: key }) + "#ledger"}
              >
                {label}
              </Link>
            ))}
          </nav>
          {!sales.length && <p>No matching sales.</p>}
          {sales.slice(0, pageSize).map((sale) => (
            <Entry key={sale.id} sale={sale} />
          ))}
          <Pager
            index={page}
            more={sales.length > pageSize}
            url={(n) => url({ affiliates: String(n) }) + "#ledger"}
          />
        </section>
      </div>
    </>
  );
}
